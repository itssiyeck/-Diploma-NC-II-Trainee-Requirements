<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Requirement;
use App\Models\RequirementType;
use App\Support\ApiAuth;
use App\Support\DiplomaRequirements;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class InternController extends Controller
{
    /**
     * Search an intern by Batch and Full Name (matching portal behavior)
     */
    public function search(Request $request): JsonResponse
    {
        $batch = trim($request->query('batch_number', $request->query('batch', '')));
        $name = trim($request->query('name', ''));

        if (empty($batch) || empty($name)) {
            return response()->json([
                'found' => false,
                'error' => 'Batch and full name query parameters are required.'
            ], 400);
        }

        $searchBatch = $batch;
        if (str_contains($batch, '0124')) {
            $searchBatch = str_replace('0124', '0142', $batch);
        }
        $cleanBatch = str_ireplace('batch-', '', $batch);
        $withBatch = 'Batch-' . $cleanBatch;

        $intern = Intern::with('requirements.requirementType')
            ->where(function ($q) use ($batch, $searchBatch, $cleanBatch, $withBatch) {
                $q->where('batch_number', 'LIKE', "%{$batch}%")
                  ->orWhere('batch_number', 'LIKE', "%{$searchBatch}%")
                  ->orWhere('batch_number', 'LIKE', "%{$cleanBatch}%")
                  ->orWhere('batch_number', 'LIKE', "%{$withBatch}%");
            })
            ->where('full_name', 'LIKE', "%{$name}%")
            ->first();

        if (!$intern) {
            return response()->json([
                'found' => false,
                'message' => 'No student found for the given batch and name.',
                'search' => ['batch' => $batch, 'name' => $name]
            ], 404);
        }

        return response()->json([
            'found' => true,
            'data' => $this->internPayload($intern),
        ]);
    }

    /**
     * List all interns, optionally filtered by batch
     */
    public function index(Request $request): JsonResponse
    {
        $query = Intern::with('requirements.requirementType');

        if ($request->has('batch') && !empty($request->query('batch'))) {
            $query->where('batch_number', 'LIKE', '%' . $request->query('batch') . '%');
        }

        $interns = $query->orderBy('batch_number')->orderBy('full_name')->get();

        return response()->json($interns->map(fn (Intern $intern) => $this->internPayload($intern))->values());
    }

    /**
     * Serialise an intern in the exact shape the frontend expects. Requirement
     * names, remarks and ordering all come from the requirement_types table.
     */
    private function internPayload(Intern $intern): array
    {
        $lacking = $intern->requirements->where('status', 'lacking')->count();
        $pending = $intern->requirements->where('status', 'pending')->count();
        $submitted = $intern->requirements->where('status', 'submitted')->count();

        $requirements = $intern->requirements
            ->sortBy(function (Requirement $req) {
                $type = $req->requirementType;
                return sprintf('%02d|%s', $type?->sort_order ?? 99, $req->id);
            })
            ->map(function (Requirement $req) {
                $type = $req->requirementType;
                return [
                    'id' => $req->id,
                    'requirement_type_id' => $req->requirement_type_id,
                    'name' => $type?->name ?? $req->requirement_name,
                    'status' => $req->status,
                    'remarks' => $req->remarks,
                    'document_url' => $req->document_url,
                    'scanned_at' => $req->scanned_at ? $req->scanned_at->format('M d, Y') : null,
                ];
            })->values();

        return [
            'id' => $intern->id,
            'full_name' => $intern->full_name,
            'batch_number' => $intern->batch_number,
            'school_year' => $intern->school_year,
            'student_id' => $intern->student_id,
            'section' => $intern->section ?? null,
            'email' => $intern->email,
            'department' => $intern->department,
            'program_type' => $intern->program_type ?? null,
            'program_code' => $intern->program_code ?? null,
            'program_name' => $intern->program_name ?? null,
            'program_department' => $intern->program_department ?? null,
            'year_level' => $intern->year_level ?? null,
            'overall_status' => $intern->overall_status,
            'lacking_count' => $lacking,
            'pending_count' => $pending,
            'submitted_count' => $submitted,
            'requirements' => $requirements,
        ];
    }

    /**
     * Create a new intern and seed the seven prescribed requirements straight
     * from the requirement_types catalog.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'full_name' => 'required|string|max:255',
            'batch_number' => 'required|string|max:50',
            'school_year' => 'nullable|string|max:20',
            'student_id' => 'nullable|string|max:50',
            'section' => 'sometimes|nullable|string|in:A,B,C,D',
            'email' => 'nullable|email|max:255',
            'department' => 'nullable|string|max:255',
            'program_type' => 'sometimes|nullable|in:ncii,diploma',
            'program_code' => 'sometimes|nullable|string|max:20',
            'program_name' => 'sometimes|nullable|string|max:255',
            'program_department' => 'sometimes|nullable|string|max:255',
            'year_level' => 'sometimes|nullable|string|max:20',
            'overall_status' => 'sometimes|in:complete,incomplete,pending',
        ]);

        $batch = \App\Models\Batch::where('batch_number', $validated['batch_number'])->first();

        // One trainee per name per batch. A repeated signup must open the
        // existing clearance instead of appending a second record.
        $existing = Intern::where('batch_number', $validated['batch_number'])
            ->whereRaw('LOWER(TRIM(full_name)) = ?', [mb_strtolower(trim(preg_replace('/\s+/', ' ', $validated['full_name'])))])
            ->first();
        if ($existing) {
            return response()->json([
                'error' => $validated['full_name'] . ' is already enrolled in ' . $validated['batch_number'] . '. Open that trainee\'s existing clearance instead of creating a duplicate record.',
            ], 409);
        }

        // The batch decides the program context when the caller does not send
        // it (plain signup only knows the batch number).
        $programType = $validated['program_type'] ?? ($batch->program_type ?? 'ncii');
        $validated['program_type'] = $programType;
        foreach (['program_code', 'program_name', 'program_department', 'year_level'] as $key) {
            if (empty($validated[$key]) && $batch) {
                $validated[$key] = $batch->{$key} ?? null;
            }
        }
        if (empty($validated['school_year']) && $batch) {
            $validated['school_year'] = $batch->school_year ?? null;
        }

        $intern = Intern::create($validated);

        // Seed the checklist the batch actually issued. A diploma batch with
        // no documents therefore starts empty instead of inheriting the NC II
        // catalog.
        $definitions = \App\Models\BatchRequirement::where('batch_number', $validated['batch_number'])
            ->orderBy('sort_order')
            ->get();
        if ($definitions->isEmpty()) {
            $defaults = \Illuminate\Support\Facades\DB::table('program_requirement_defaults as d')
                ->join('requirement_types as t', 't.id', '=', 'd.requirement_type_id')
                ->where('d.program_type', $programType)
                ->where('d.is_default', true)
                ->orderBy('d.sort_order')
                ->get(['t.id as requirement_type_id', 't.name', 't.default_remarks as remarks']);
            foreach ($defaults as $row) {
                Requirement::create([
                    'intern_id' => $intern->id,
                    'requirement_type_id' => $row->requirement_type_id,
                    'requirement_name' => $row->name,
                    'status' => 'lacking',
                    'remarks' => $row->remarks,
                ]);
            }
        } else {
            foreach ($definitions as $definition) {
                Requirement::create([
                    'intern_id' => $intern->id,
                    'requirement_type_id' => $definition->requirement_type_id,
                    'requirement_name' => $definition->name,
                    'status' => 'lacking',
                ]);
            }
        }

        // A 3-Year Diploma student is always scoped to the fixed five-document
        // checklist, even if the batch preset was empty or custom.
        if ($programType === 'diploma') {
            DiplomaRequirements::ensureForIntern($intern);
        }

        $intern->load('requirements.requirementType');

        return response()->json([
            'message' => 'Intern registered successfully.',
            'intern' => $this->internPayload($intern),
        ], 201);
    }

    /**
     * Update intern credentials (Admin function)
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $intern = Intern::find($id);

        if (!$intern) {
            return response()->json(['error' => 'Intern not found'], 404);
        }

        $validated = $request->validate([
            'full_name' => 'sometimes|string|max:255',
            'batch_number' => 'sometimes|string|max:50',
            'school_year' => 'sometimes|nullable|string|max:20',
            'student_id' => 'sometimes|nullable|string|max:50',
            'section' => 'sometimes|nullable|string|in:A,B,C,D',
            'department' => 'sometimes|nullable|string|max:255',
            'program_type' => 'sometimes|nullable|in:ncii,diploma',
            'program_code' => 'sometimes|nullable|string|max:20',
            'program_name' => 'sometimes|nullable|string|max:255',
            'program_department' => 'sometimes|nullable|string|max:255',
            'year_level' => 'sometimes|nullable|string|max:20',
            'email' => 'sometimes|nullable|email',
            'overall_status' => 'sometimes|in:complete,incomplete,pending',
        ]);

        $intern->update($validated);

        return response()->json([
            'message' => 'Intern credentials updated successfully.',
            'intern' => $intern
        ]);
    }

    /**
     * Permanently delete an enrolled student record (Super Admin only).
     *
     * Related requirement/submission rows and notification rows go first,
     * then the intern row. A linked student login profile is removed only when
     * it is a plain student account (role = user) that is not shared with any
     * other intern. Files on disk and SQL backups are never touched.
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        if (!ApiAuth::superAdmin($request)) {
            return response()->json([
                'error' => 'Forbidden: an authenticated Super Admin session is required.',
            ], 403);
        }

        $intern = Intern::find($id);
        if (!$intern) {
            return response()->json(['error' => 'Student record not found.'], 404);
        }

        $summary = DB::transaction(function () use ($intern) {
            $requirements = DB::table('requirements')->where('intern_id', $intern->id)->pluck('id')->all();

            if (Schema::hasTable('notifications')) {
                DB::table('notifications')->where('intern_id', $intern->id)->delete();
                if (!empty($requirements)) {
                    DB::table('notifications')->whereIn('requirement_id', $requirements)->delete();
                }
            }

            DB::table('requirements')->where('intern_id', $intern->id)->delete();

            if (Schema::hasTable('documents')) {
                DB::table('documents')->where('intern_id', $intern->id)->delete();
            }

            $profileDeleted = false;
            $email = trim((string) $intern->email);
            if ($email !== '') {
                $lower = mb_strtolower($email);
                $emailTakenByOtherIntern = DB::table('interns')
                    ->where('id', '!=', $intern->id)
                    ->whereRaw('LOWER(TRIM(email)) = ?', [$lower])
                    ->exists();
                $profiles = DB::table('profiles')->whereRaw('LOWER(TRIM(email)) = ?', [$lower])->get();

                // Only clean up a single plain student login that belongs to
                // this intern alone. Admin, Super Admin and trainer accounts
                // are never removed here.
                if (!$emailTakenByOtherIntern && $profiles->count() === 1 && $profiles->first()->role === 'user') {
                    $profileId = $profiles->first()->id;
                    if (Schema::hasTable('api_tokens')) {
                        DB::table('api_tokens')->where('profile_id', $profileId)->delete();
                    }
                    if (Schema::hasTable('notifications')) {
                        DB::table('notifications')->where('profile_id', $profileId)->delete();
                    }
                    if (Schema::hasTable('password_reset_tokens')) {
                        DB::table('password_reset_tokens')->where('email', $email)->delete();
                    }
                    DB::table('profiles')->where('id', $profileId)->delete();
                    $profileDeleted = true;
                }
            }

            DB::table('interns')->where('id', $intern->id)->delete();

            return [
                'requirements_deleted' => count($requirements),
                'profile_deleted' => $profileDeleted,
            ];
        });

        return response()->json([
            'message' => 'Student record deleted.',
            'deleted' => [
                'intern_id' => $intern->id,
                'full_name' => $intern->full_name,
                'student_id' => $intern->student_id,
                'requirements_deleted' => $summary['requirements_deleted'],
                'profile_deleted' => $summary['profile_deleted'],
            ],
        ]);
    }
}
