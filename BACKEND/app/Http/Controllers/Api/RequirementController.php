<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Requirement;
use App\Models\RequirementType;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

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

        if (!$type) {
            return response()->json([
                'error' => 'Unknown requirement. Only the seven prescribed requirement types can be added.',
                'requirement_types' => RequirementType::orderBy('sort_order')->get(['id', 'slug', 'name', 'sort_order']),
            ], 422);
        }

        $exists = Requirement::where('intern_id', $validated['intern_id'])
            ->where(function ($q) use ($type) {
                $q->where('requirement_type_id', $type->id)
                  ->orWhere('requirement_name', $type->name);
            })
            ->exists();

        if ($exists) {
            return response()->json([
                'error' => 'This requirement already exists for the intern.',
            ], 409);
        }

        $status = $validated['status'] ?? 'lacking';

        $req = Requirement::create([
            'intern_id' => $validated['intern_id'],
            'requirement_type_id' => $type->id,
            'requirement_name' => $type->name,
            'status' => $status,
            'remarks' => $validated['remarks'] ?? $type->default_remarks,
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

        $req->update($validated);
        $req->load('requirementType');

        return response()->json([
            'message' => 'Requirement updated successfully.',
            'requirement' => $this->payload($req),
        ]);
    }

    /**
     * Delete a requirement. Prescribed requirements are protected so every
     * intern always keeps exactly one row per requirement type; update the
     * status instead of deleting.
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $req = Requirement::find($id);

        if (!$req) {
            return response()->json(['error' => 'Requirement not found'], 404);
        }

        if ($denied = $this->authorizeInternAccess($request, (string) $req->intern_id)) {
            return $denied;
        }

        if ($req->requirement_type_id !== null) {
            return response()->json([
                'error' => 'Prescribed requirements cannot be deleted. Update the status instead.',
            ], 409);
        }

        $req->delete();

        return response()->json([
            'message' => 'Requirement deleted successfully.'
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
