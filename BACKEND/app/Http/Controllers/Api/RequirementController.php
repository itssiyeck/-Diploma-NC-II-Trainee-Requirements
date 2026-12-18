<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Notification;
use App\Models\Profile;
use App\Models\Requirement;
use App\Models\RequirementType;
use App\Support\ApiAuth;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class RequirementController extends Controller
{
    private function authorizeInternAccess(Request $request, string $internId): ?JsonResponse
    {
        $user = $request->user();
        if ($user && !$user->is_admin) {
            $intern = Intern::find($internId);
            if (!$intern || (strcasecmp((string) $user->email, (string) $intern->email) !== 0 && strcasecmp((string) $user->name, (string) $intern->full_name) !== 0)) {
                return response()->json(['error' => 'Unauthorized: you can only modify your own requirements.'], 403);
            }
        }
        return null;
    }

    /**
     * Attach one of the seven prescribed requirements to an intern. The type is
     * resolved from the requirement_types catalog so no free-text requirement
     * name (and therefore no duplicate slot) can be introduced.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'intern_id' => 'required|string|exists:interns,id',
            'requirement_type_id' => 'sometimes|nullable|integer|exists:requirement_types,id',
            'requirement_name' => 'sometimes|nullable|string|max:255',
            'status' => 'sometimes|in:submitted,pending,lacking',
            'remarks' => 'sometimes|nullable|string',
            'document_url' => 'sometimes|nullable|string',
        ]);

        if ($denied = $this->authorizeInternAccess($request, $validated['intern_id'])) {
            return $denied;
        }

        $type = null;
        if (!empty($validated['requirement_type_id'])) {
            $type = RequirementType::find($validated['requirement_type_id']);
        } elseif (!empty($validated['requirement_name'])) {
            $name = trim($validated['requirement_name']);
            $type = RequirementType::where('name', $name)->first();
        }

        // Diploma batches can also carry custom documents (an empty preset
        // checklist is valid), so a free-text name is allowed when it is not
        // one of the prescribed catalog rows.
        $customName = trim((string) ($validated['requirement_name'] ?? ''));
        if (!$type && $customName === '') {
            return response()->json([
                'error' => 'Choose a prescribed requirement type or enter a custom requirement name.',
                'requirement_types' => RequirementType::orderBy('sort_order')->get(['id', 'slug', 'name', 'sort_order']),
            ], 422);
        }

        $exists = Requirement::where('intern_id', $validated['intern_id'])
            ->where(function ($q) use ($type, $customName) {
                if ($type) {
                    $q->where('requirement_type_id', $type->id)
                      ->orWhere('requirement_name', $type->name);
                } else {
                    $q->whereRaw('LOWER(requirement_name) = ?', [mb_strtolower($customName)]);
                }
            })
            ->exists();

        if ($exists) {
            return response()->json([
                'error' => 'This requirement already exists for the intern.',
            ], 409);
        }

        $status = $validated['status'] ?? 'lacking';
        $name = $type ? $type->name : $customName;

        $req = Requirement::create([
            'intern_id' => $validated['intern_id'],
            'requirement_type_id' => $type?->id,
            'requirement_name' => $name,
            'status' => $status,
            'remarks' => $validated['remarks'] ?? ($type?->default_remarks),
            'document_url' => $validated['document_url'] ?? null,
            'scanned_at' => $status === 'submitted' ? now() : null,
        ]);

        $req->load('requirementType');

        return response()->json([
            'message' => 'Requirement created successfully.',
            'requirement' => $this->payload($req),
        ], 201);
    }

    /**
     * Update status, remarks, or document URL of a requirement
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $req = Requirement::find($id);

        if (!$req) {
            return response()->json(['error' => 'Requirement not found'], 404);
        }

        if ($denied = $this->authorizeInternAccess($request, (string) $req->intern_id)) {
            return $denied;
        }

        $validated = $request->validate([
            'status' => 'sometimes|in:submitted,pending,lacking',
            'remarks' => 'sometimes|nullable|string',
            'document_url' => 'sometimes|nullable|string',
            'scanned_at' => 'sometimes|nullable',
        ]);

        if (isset($validated['status']) && $validated['status'] === 'submitted' && empty($req->scanned_at)) {
            $validated['scanned_at'] = now();
        }

        $previousStatus = $req->status;
        $req->update($validated);
        $req->load('requirementType');

        // A student upload enters the Admin queue as a real ojt_db row.
        if ($req->status === 'pending' && $previousStatus !== 'pending') {
            $this->notifyAdminsOfUpload($req);
        }

        return response()->json([
            'message' => 'Requirement updated successfully.',
            'requirement' => $this->payload($req),
        ]);
    }

    /**
     * Admin / Super Admin verdict on a PENDING student upload.
     */
    public function review(Request $request, string $id): JsonResponse
    {
        $reviewer = ApiAuth::admin($request);
        if (!$reviewer) {
            return response()->json(['error' => 'Forbidden: an Administrator session is required.'], 403);
        }

        $validated = $request->validate([
            'decision' => 'required|string|in:approve,approved,reject,return,returned',
            'remarks' => 'sometimes|nullable|string',
        ]);

        $req = Requirement::find($id);
        if (!$req) {
            return response()->json(['error' => 'Requirement not found.'], 404);
        }
        if ($req->status !== 'pending') {
            return response()->json(['error' => 'Only requirements waiting for review can be approved or returned.'], 409);
        }

        $verdict = strtolower($validated['decision']);
        $approved = in_array($verdict, ['approve', 'approved'], true);
        $note = trim((string) ($validated['remarks'] ?? ''));
        $by = $reviewer->full_name ?: $reviewer->email;

        if ($approved) {
            $req->status = 'submitted';
            $req->remarks = $note ?: 'Approved by ' . $by . '. Uploaded scan verified.';
            if (!$req->scanned_at) {
                $req->scanned_at = now();
            }
        } else {
            $req->status = 'lacking';
            $req->remarks = $note ?: 'Returned by ' . $by . '. Please upload a clearer copy.';
        }
        $req->save();
        $req->load('requirementType');

        // Close the admin inbox rows for this upload.
        Notification::where('requirement_id', $req->id)
            ->whereNull('read_at')
            ->update([
                'read_at' => now(),
                'decision' => $approved ? 'approved' : 'returned',
                'reviewed_by' => $by,
                'reviewed_at' => now(),
            ]);

        // The trainee gets an approval notice when the scan is accepted.
        if ($approved) {
            $intern = Intern::find($req->intern_id);
            $profile = $intern && $intern->email
                ? Profile::whereRaw('LOWER(email) = ?', [mb_strtolower($intern->email)])->first()
                : null;
            Notification::create([
                'profile_id' => $profile?->id,
                'intern_id' => $intern?->id,
                'type' => 'requirement_approved',
                'title' => 'Requirement approved',
                'message' => 'Your ' . $req->requirement_name . ' was verified by ' . $by . '.',
                'requirement_id' => $req->id,
                'requirement_name' => $req->requirement_name,
                'document_url' => $req->document_url,
                'requirement_status' => $req->status,
                'decision' => 'approved',
                'reviewed_by' => $by,
                'reviewed_at' => now(),
                'read_at' => null,
            ]);
        }

        $intern = Intern::with('requirements.requirementType')->find($req->intern_id);
        $this->syncOverallStatus($intern);

        return response()->json([
            'message' => $approved
                ? 'Upload approved and marked SUBMITTED.'
                : 'Upload returned to the student as LACKING.',
            'requirement' => $this->payload($req),
            'intern' => $intern ? $this->internPayload($intern) : null,
        ]);
    }

    /**
     * A student withdraws a mistake while it is still PENDING.
     */
    public function deletePending(Request $request, string $id): JsonResponse
    {
        $req = Requirement::find($id);
        if (!$req) {
            return response()->json(['error' => 'Requirement not found.'], 404);
        }
        if ($req->status !== 'pending') {
            return response()->json(['error' => 'Only uploads still waiting for review can be deleted.'], 409);
        }

        $actor = $request->input('actor', []);
        $by = is_array($actor) && (!empty($actor['name']) || !empty($actor['email']))
            ? ($actor['name'] ?? $actor['email'])
            : 'Student';

        $req->status = 'lacking';
        $req->document_url = null;
        $req->scanned_at = null;
        $req->remarks = 'Uploaded file deleted by the student. Please upload the correct document.';
        $req->save();
        $req->load('requirementType');

        Notification::where('requirement_id', $req->id)
            ->whereNull('read_at')
            ->update([
                'read_at' => now(),
                'decision' => 'withdrawn',
                'reviewed_by' => $by,
                'reviewed_at' => now(),
            ]);

        $intern = Intern::with('requirements.requirementType')->find($req->intern_id);
        $this->syncOverallStatus($intern);

        return response()->json([
            'message' => 'Uploaded file deleted. The requirement is LACKING again.',
            'requirement' => $this->payload($req),
            'intern' => $intern ? $this->internPayload($intern) : null,
        ]);
    }

    private function notifyAdminsOfUpload(Requirement $req): void
    {
        $intern = Intern::find($req->intern_id);
        if (!$intern) {
            return;
        }

        Notification::create([
            'intern_id' => $intern->id,
            'type' => 'requirement_upload',
            'title' => 'New requirement upload',
            'message' => $intern->full_name . ' submitted ' . $req->requirement_name . ' for review.',
            'requirement_id' => $req->id,
            'requirement_name' => $req->requirement_name,
            'document_url' => $req->document_url,
            'requirement_status' => $req->status,
            'meta' => [
                'intern_name' => $intern->full_name,
                'batch_number' => $intern->batch_number,
                'student_id' => $intern->student_id,
            ],
        ]);
    }

    private function syncOverallStatus(?Intern $intern): void
    {
        if (!$intern) {
            return;
        }

        $rows = $intern->requirements;
        $lacking = $rows->where('status', 'lacking')->count();
        $pending = $rows->where('status', 'pending')->count();
        $intern->overall_status = $lacking === 0 && $pending === 0
            ? 'complete'
            : ($pending > 0 ? 'pending' : 'incomplete');
        $intern->save();
    }

    private function internPayload(Intern $intern): array
    {
        $intern->load('requirements.requirementType');

        return [
            'id' => $intern->id,
            'full_name' => $intern->full_name,
            'batch_number' => $intern->batch_number,
            'school_year' => $intern->school_year,
            'student_id' => $intern->student_id,
            'email' => $intern->email,
            'department' => $intern->department,
            'program_type' => $intern->program_type ?? null,
            'program_code' => $intern->program_code ?? null,
            'program_name' => $intern->program_name ?? null,
            'program_department' => $intern->program_department ?? null,
            'year_level' => $intern->year_level ?? null,
            'overall_status' => $intern->overall_status,
            'requirements' => $intern->requirements->map(fn (Requirement $req) => $this->payload($req))->values(),
        ];
    }

    /**
     * Permanently delete a requirement / submission row (Super Admin only).
     *
     * Notification rows that point at the requirement are removed first.
     * The parent intern's overall clearance status is then recalculated from
     * the remaining requirement rows.
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        if (!ApiAuth::superAdmin($request)) {
            return response()->json([
                'error' => 'Forbidden: an authenticated Super Admin session is required.',
            ], 403);
        }

        $req = Requirement::find($id);

        if (!$req) {
            return response()->json(['error' => 'Requirement not found.'], 404);
        }

        $internId = $req->intern_id;
        $reqId = $req->id;

        DB::transaction(function () use ($req, $reqId) {
            Notification::where('requirement_id', $reqId)->delete();
            $req->delete();
        });

        $intern = Intern::with('requirements')->find($internId);
        $this->syncOverallStatus($intern);

        return response()->json([
            'message' => 'Requirement deleted successfully.',
            'deleted' => [
                'requirement_id' => $reqId,
                'intern_id' => $internId,
            ],
            'intern' => $intern ? $this->internPayload($intern) : null,
        ]);
    }

    private function payload(Requirement $req): array
    {
        return [
            'id' => $req->id,
            'intern_id' => $req->intern_id,
            'requirement_type_id' => $req->requirement_type_id,
            'name' => $req->requirementType?->name ?? $req->requirement_name,
            'status' => $req->status,
            'remarks' => $req->remarks,
            'document_url' => $req->document_url,
            'scanned_at' => $req->scanned_at ? $req->scanned_at->format('M d, Y') : null,
        ];
    }
}
