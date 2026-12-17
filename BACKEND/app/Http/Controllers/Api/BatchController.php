<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Batch;
use App\Models\BatchRequirement;
use App\Models\Intern;
use App\Models\Profile;
use App\Models\Requirement;
use App\Models\RequirementType;
use App\Models\Trainer;
use App\Models\TrainerBatchRequirement;
use App\Models\TrainerRequirement;
use App\Models\TrainerRequirementType;
use App\Support\ApiAuth;
use App\Support\DiplomaRequirements;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Super Admin batch management. Every write path requires an authenticated
 * super_admin bearer token; reads stay open so the Batch dropdowns can load
 * the live ojt_db registry.
 */
class BatchController extends Controller
{
    private const DEFAULT_TRAINER_PASSWORD = 'trainer123';

    public function index(): JsonResponse
    {
        $studentCounts = DB::table('interns')
            ->select('batch_number', DB::raw('COUNT(*) as total_students'))
            ->groupBy('batch_number')
            ->pluck('total_students', 'batch_number');

        $trainers = DB::table('trainers')->orderBy('full_name')->get();

        $batchRequirements = DB::table('batch_requirements')
            ->orderBy('sort_order')
            ->get()
            ->groupBy('batch_number');

        $trainerBatchRequirements = DB::table('trainer_batch_requirements')
            ->orderBy('sort_order')
            ->get()
            ->groupBy('batch_number');

        $batches = DB::table('batches')
            ->orderBy('batch_number')
            ->get()
            ->map(fn ($b) => $this->payload($b, $studentCounts, $trainers, $batchRequirements, $trainerBatchRequirements))
            ->values()
            ->all();

        $known = array_column($batches, 'batch_number');
        foreach ($studentCounts as $batchNumber => $total) {
            if (!in_array($batchNumber, $known, true)) {
                $batches[] = [
                    'batch_number' => $batchNumber,
                    'school_year' => null,
                    'batch_type' => 'student',
                    'batch_name' => $batchNumber,
                    'department' => null,
                    'schedule_status' => null,
                    'assigned_trainer' => null,
                    'total_students' => (int) $total,
                    'total_trainers' => 0,
                    'program_type' => null,
                    'program_code' => null,
                    'program_name' => null,
                    'program_department' => null,
                    'year_level' => null,
                    'requirements' => [],
                    'trainer_requirements' => [],
                ];
            }
        }

        return response()->json(['batches' => $batches]);
    }

    public function store(Request $request): JsonResponse
    {
        if (!ApiAuth::superAdmin($request)) {
            return response()->json(['error' => 'Forbidden: an authenticated Super Admin session is required.'], 403);
        }

        $validated = $request->validate([
            'batch_type' => 'sometimes|in:student,trainer',
            'batch_number' => 'required|string|max:100',
            'school_year' => 'sometimes|nullable|string|max:20',
            'batch_name' => 'sometimes|nullable|string|max:255',
            'department' => 'required|string|max:255',
            'program_type' => 'sometimes|nullable|in:ncii,diploma',
            'program_code' => 'sometimes|nullable|string|max:20',
            'program_name' => 'sometimes|nullable|string|max:255',
            'program_department' => 'sometimes|nullable|string|max:255',
            'year_level' => 'sometimes|nullable|string|max:20',
            'schedule_status' => 'sometimes|nullable|string|max:255',
            'assigned_trainer' => 'sometimes|nullable|string|max:255',

            'students' => 'sometimes|array',
            'students.*.full_name' => 'required|string|max:255',
            'students.*.student_id' => 'sometimes|nullable|string|max:50',
            'students.*.section' => 'sometimes|nullable|string|in:A,B,C,D',
            'students.*.email' => 'sometimes|nullable|email|max:255',
            'students.*.department' => 'sometimes|nullable|string|max:255',
            'students.*.school_year' => 'sometimes|nullable|string|max:20',

            // Selected trainee requirement definitions: catalog rows by id,
            // and/or free-text custom names.
            'requirements' => 'sometimes|array',
            'requirements.*.requirement_type_id' => 'sometimes|nullable|integer|exists:requirement_types,id',
            'requirements.*.name' => 'sometimes|nullable|string|max:255',

            'trainers' => 'sometimes|array',
            'trainers.*.full_name' => 'required|string|max:255',
            'trainers.*.email' => 'sometimes|nullable|email|max:255',
            'trainers.*.specialization' => 'sometimes|nullable|string|max:255',

            // Selected trainer requirement definitions: catalog rows by id,
            // and/or free-text custom names.
            'trainer_requirements' => 'sometimes|array',
            'trainer_requirements.*.trainer_requirement_type_id' => 'sometimes|nullable|integer|exists:trainer_requirement_types,id',
            'trainer_requirements.*.name' => 'sometimes|nullable|string|max:255',
        ]);

        $batchNumber = trim($validated['batch_number']);

        if (Batch::where('batch_number', $batchNumber)->exists()) {
            return response()->json([
                'error' => 'That batch already exists. Pick a different batch number, or add people to the existing batch.',
            ], 409);
        }

        $students = $validated['students'] ?? [];
        $trainers = $validated['trainers'] ?? [];
        $batchType = $validated['batch_type'] ?? (count($students) === 0 && count($trainers) > 0 ? 'trainer' : 'student');
        $schoolYear = $this->cleanYear($validated['school_year'] ?? null);

        // Program family + diploma track. A diploma batch must name one of the
        // seven tracks stored in ojt_db plus a valid Year Level; everything
        // else is kept as NC II / short course.
        $programType = ($validated['program_type'] ?? null) === 'diploma' ? 'diploma' : 'ncii';
        $track = null;
        if ($programType === 'diploma') {
            $track = DB::table('diploma_tracks')
                ->where('code', strtoupper(trim((string) ($validated['program_code'] ?? ''))))
                ->first();
            if (!$track) {
                return response()->json(['error' => 'Choose one of the seven 3-year diploma tracks for this batch.'], 422);
            }
            if (!in_array($validated['year_level'] ?? '', ['1st Year', '2nd Year', '3rd Year'], true)) {
                return response()->json(['error' => 'Choose the year level (1st, 2nd or 3rd Year) for this diploma batch.'], 422);
            }
        }

        $programCode = $track ? $track->code : ($validated['program_code'] ?? null);
        $programName = $track ? $track->name : ($validated['program_name'] ?? null);
        $programDepartment = $track ? $track->department : ($validated['program_department'] ?? null);
        $yearLevel = $programType === 'diploma' ? $validated['year_level'] : ($validated['year_level'] ?? null);

        $studentRequirements = array_key_exists('requirements', $validated)
            ? $this->resolveStudentRequirements($validated['requirements'])
            : $this->defaultStudentRequirements($programType);
        if ($programType === 'diploma') {
            $existingNames = array_map(
                fn (array $item) => mb_strtolower(trim((string) ($item['name'] ?? ''))),
                $studentRequirements
            );
            foreach (DiplomaRequirements::batchDefinitions() as $definition) {
                if (!in_array(mb_strtolower($definition['name']), $existingNames, true)) {
                    $studentRequirements[] = $definition;
                }
            }
        }
        $trainerRequirements = $this->resolveTrainerRequirements(
            array_key_exists('trainer_requirements', $validated) ? $validated['trainer_requirements'] : null
        );

        $createdAccounts = [];
        $batch = null;

        DB::transaction(function () use (
            $validated,
            $batchNumber,
            $batchType,
            $schoolYear,
            $students,
            $trainers,
            $studentRequirements,
            $trainerRequirements,
            $programType,
            $programCode,
            $programName,
            $programDepartment,
            $yearLevel,
            &$createdAccounts,
            &$batch
        ) {
            $batch = Batch::create([
                'batch_number' => $batchNumber,
                'school_year' => $schoolYear,
                'batch_type' => $batchType,
                'batch_name' => ($validated['batch_name'] ?? null) ?: $batchNumber,
                'department' => $validated['department'],
                'program_type' => $programType,
                'program_code' => $programCode,
                'program_name' => $programName,
                'program_department' => $programDepartment,
                'year_level' => $yearLevel,
                'schedule_status' => $validated['schedule_status'] ?? null,
                'assigned_trainer' => $validated['assigned_trainer'] ?? null,
            ]);

            if (count($students) > 0) {
                $this->storeStudentRequirementDefinitions($batchNumber, $studentRequirements);
            }

            $seenNames = [];
            foreach ($students as $student) {
                // Never create two clearance records with the same name in one
                // batch, even if the roster form repeats a row.
                $nameKey = mb_strtolower(trim(preg_replace('/\s+/', ' ', $student['full_name'])));
                if (isset($seenNames[$nameKey])) {
                    continue;
                }
                $seenNames[$nameKey] = true;

                $intern = Intern::create([
                    'full_name' => $student['full_name'],
                    'batch_number' => $batchNumber,
                    'school_year' => $this->cleanYear($student['school_year'] ?? null) ?: $schoolYear,
                    'student_id' => $student['student_id'] ?? null,
                    'section' => $student['section'] ?? null,
                    'email' => $student['email'] ?? null,
                    'department' => $student['department'] ?? $validated['department'],
                    'program_type' => $programType,
                    'program_code' => $programCode,
                    'program_name' => $programName,
                    'program_department' => $programDepartment,
                    'year_level' => $yearLevel,
                    'overall_status' => 'incomplete',
                ]);

                // Every new trainee starts with the selected batch
                // requirements initialized as LACKING.
                $this->seedStudentRequirements($intern, $studentRequirements);
            }

            if (count($trainers) > 0) {
                $this->storeTrainerRequirementDefinitions($batchNumber, $trainerRequirements);
            }

            foreach ($trainers as $trainer) {
                $result = $this->attachTrainer($trainer, $batchNumber);
                if ($result['account']) {
                    $createdAccounts[] = $result['account'];
                }
                $this->seedTrainerRequirements($result['trainer'], $trainerRequirements);
            }
        });

        return response()->json([
            'message' => 'Batch created in ojt_db with its trainer roster and requirement slots.',
            'batch' => [
                'batch_number' => $batchNumber,
                'school_year' => $schoolYear,
                'batch_type' => $batchType,
                'batch_name' => ($validated['batch_name'] ?? null) ?: $batchNumber,
                'department' => $validated['department'],
                'program_type' => $programType,
                'program_code' => $programCode,
                'program_name' => $programName,
                'program_department' => $programDepartment,
                'year_level' => $yearLevel,
                'schedule_status' => $validated['schedule_status'] ?? null,
                'assigned_trainer' => $validated['assigned_trainer'] ?? null,
                'total_students' => count($students),
                'total_trainers' => count($trainers),
                'requirements' => $studentRequirements,
                'trainer_requirements' => $trainerRequirements,
            ],
            'created_trainer_logins' => $createdAccounts,
        ], 201);
    }

    /**
     * Add or assign a trainer account to an existing batch.
     */
    public function storeTrainer(Request $request): JsonResponse
    {
        if (!ApiAuth::superAdmin($request)) {
            return response()->json(['error' => 'Forbidden: an authenticated Super Admin session is required.'], 403);
        }

        $validated = $request->validate([
            'batch_number' => 'required|string|max:100',
            'full_name' => 'required|string|max:255',
            'email' => 'sometimes|nullable|email|max:255',
            'specialization' => 'sometimes|nullable|string|max:255',
            'trainer_requirements' => 'sometimes|array',
            'trainer_requirements.*.trainer_requirement_type_id' => 'sometimes|nullable|integer|exists:trainer_requirement_types,id',
            'trainer_requirements.*.name' => 'sometimes|nullable|string|max:255',
        ]);

        $batch = Batch::where('batch_number', trim($validated['batch_number']))->first();
        if (!$batch) {
            return response()->json(['error' => 'Batch not found in ojt_db.'], 404);
        }

        if (array_key_exists('trainer_requirements', $validated)) {
            $definitions = $this->resolveTrainerRequirements($validated['trainer_requirements']);
        } else {
            $definitions = $this->existingTrainerRequirementDefinitions($batch->batch_number);
            if (empty($definitions)) {
                $definitions = $this->resolveTrainerRequirements(null);
            }
        }

        $account = null;
        $trainer = DB::transaction(function () use ($validated, $batch, $definitions, &$account) {
            $this->storeTrainerRequirementDefinitions($batch->batch_number, $definitions);

            // Seed every trainer with the full (union) definition list stored
            // for this batch, so assigning one trainer never leaves gaps.
            $batchDefinitions = $this->existingTrainerRequirementDefinitions($batch->batch_number);
            if (empty($batchDefinitions)) {
                $batchDefinitions = $definitions;
            }

            $result = $this->attachTrainer($validated, $batch->batch_number);
            $account = $result['account'];
            $this->seedTrainerRequirements($result['trainer'], $batchDefinitions);

            if (empty($batch->assigned_trainer)) {
                $batch->assigned_trainer = $validated['full_name'];
                $batch->save();
            }

            return $result['trainer'];
        });

        return response()->json([
            'message' => 'Trainer assigned to the batch.',
            'trainer' => $trainer->load('requirements'),
            'created_trainer_login' => $account,
        ], 201);
    }

    public function trainers(): JsonResponse
    {
        $requirements = DB::table('trainer_requirements')
            ->orderBy('requirement_name')
            ->get()
            ->groupBy('trainer_id');

        $batches = DB::table('batches')->get()->keyBy('batch_number');

        $trainers = DB::table('trainers')
            ->orderBy('batch_number')
            ->orderBy('full_name')
            ->get()
            ->map(function ($trainer) use ($requirements, $batches) {
                $rows = $requirements->get($trainer->id, collect());
                $batch = $batches->get($trainer->batch_number);

                return [
                    'id' => $trainer->id,
                    'profile_id' => $trainer->profile_id,
                    'full_name' => $trainer->full_name,
                    'email' => $trainer->email,
                    'specialization' => $trainer->specialization,
                    'batch_number' => $trainer->batch_number,
                    'program_type' => $batch->program_type ?? null,
                    'program_code' => $batch->program_code ?? null,
                    'program_name' => $batch->program_name ?? null,
                    'program_department' => $batch->program_department ?? null,
                    'requirements' => $rows->map(fn ($row) => [
                        'id' => $row->id,
                        'trainer_requirement_type_id' => $row->trainer_requirement_type_id,
                        'name' => $row->requirement_name,
                        'status' => $row->status,
                        'remarks' => $row->remarks,
                        'document_url' => $row->document_url,
                        'scanned_at' => $row->scanned_at,
                    ])->values()->all(),
                ];
            })
            ->values();

        return response()->json($trainers);
    }

    /**
     * Catalog of suggested trainer requirement types, read live from ojt_db.
     */
    public function trainerRequirementTypes(): JsonResponse
    {
        return response()->json(
            DB::table('trainer_requirement_types')
                ->orderBy('sort_order')
                ->get(['id', 'slug', 'name', 'sort_order', 'default_remarks'])
        );
    }

    /**
     * Track trainer document compliance (Super Admin / Admin only).
     */
    public function updateTrainerRequirement(Request $request, string $id): JsonResponse
    {
        $user = ApiAuth::user($request);
        if (!$user || !in_array($user->role, ['super_admin', 'admin'], true)) {
            return response()->json(['error' => 'Forbidden: an Administrator session is required.'], 403);
        }

        $validated = $request->validate([
            'status' => 'sometimes|in:submitted,pending,lacking',
            'remarks' => 'sometimes|nullable|string',
            'document_url' => 'sometimes|nullable|string',
            'scanned_at' => 'sometimes|nullable|date',
        ]);

        $requirement = TrainerRequirement::find($id);
        if (!$requirement) {
            return response()->json(['error' => 'Trainer requirement not found.'], 404);
        }

        $requirement->update($validated);

        return response()->json([
            'message' => 'Trainer requirement updated.',
            'requirement' => $requirement->fresh(),
        ]);
    }

    /**
     * Issue / update the prescribed checklist for one or more existing batches.
     * Newly ticked documents are added to every enrolled trainee as LACKING;
     * a removed document is only taken off a trainee while it is untouched
     * (still LACKING with no upload), so submitted evidence is never lost.
     */
    public function updateRequirements(Request $request): JsonResponse
    {
        if (!ApiAuth::admin($request)) {
            return response()->json(['error' => 'Forbidden: an Administrator session is required.'], 403);
        }

        $validated = $request->validate([
            'batch_numbers' => 'required|array|min:1',
            'batch_numbers.*' => 'required|string|max:100',
            'requirements' => 'present|array',
            'requirements.*.requirement_type_id' => 'sometimes|nullable|integer|exists:requirement_types,id',
            'requirements.*.name' => 'sometimes|nullable|string|max:255',
        ]);

        $batchNumbers = array_values(array_unique(array_map('trim', $validated['batch_numbers'])));
        $known = Batch::whereIn('batch_number', $batchNumbers)->pluck('batch_number')->all();
        $unknown = array_values(array_diff($batchNumbers, $known));
        if ($unknown) {
            return response()->json(['error' => 'Batch not found: ' . implode(', ', $unknown) . '.'], 404);
        }

        $definitions = $this->resolveStudentRequirements($validated['requirements']);
        $added = 0;
        $removed = 0;
        $studentsTouched = 0;

        DB::transaction(function () use ($batchNumbers, $definitions, &$added, &$removed, &$studentsTouched) {
            $names = array_map(fn (array $definition) => mb_strtolower($definition['name']), $definitions);

            foreach ($batchNumbers as $batchNumber) {
                BatchRequirement::where('batch_number', $batchNumber)->delete();
                $this->storeStudentRequirementDefinitions($batchNumber, $definitions);

                $interns = Intern::where('batch_number', $batchNumber)->get();
                foreach ($interns as $intern) {
                    $studentsTouched++;

                    $stale = Requirement::where('intern_id', $intern->id)
                        ->where('status', 'lacking')
                        ->where(function ($query) {
                            $query->whereNull('document_url')->orWhere('document_url', '');
                        })
                        ->get()
                        ->filter(fn (Requirement $req) => !in_array(mb_strtolower($req->requirement_name), $names, true));
                    foreach ($stale as $req) {
                        $req->delete();
                        $removed++;
                    }

                    $existing = Requirement::where('intern_id', $intern->id)
                        ->pluck('requirement_name')
                        ->map(fn ($name) => mb_strtolower($name))
                        ->all();
                    foreach ($definitions as $definition) {
                        if (in_array(mb_strtolower($definition['name']), $existing, true)) {
                            continue;
                        }
                        Requirement::create([
                            'intern_id' => $intern->id,
                            'requirement_type_id' => $definition['requirement_type_id'],
                            'requirement_name' => $definition['name'],
                            'status' => 'lacking',
                            'remarks' => $definition['remarks'],
                        ]);
                        $added++;
                    }

                    $this->refreshInternStatus($intern);
                }
            }
        });

        return response()->json([
            'message' => sprintf(
                '%s updated: %d prescribed document(s), %d trainee(s) synced (%d added, %d removed).',
                count($batchNumbers) === 1 ? 'Batch' : count($batchNumbers) . ' batches',
                count($definitions),
                $studentsTouched,
                $added,
                $removed
            ),
            'batches' => $batchNumbers,
        ]);
    }

    /**
     * Default checklist for a program family, read from ojt_db instead of a
     * hardcoded JS array. NC II keeps its seven documents; a diploma batch
     * starts empty.
     */
    private function defaultStudentRequirements(string $programType): array
    {
        if ($programType === 'diploma') {
            return DiplomaRequirements::batchDefinitions();
        }

        $rows = DB::table('program_requirement_defaults as d')
            ->join('requirement_types as t', 't.id', '=', 'd.requirement_type_id')
            ->where('d.program_type', $programType)
            ->where('d.is_default', true)
            ->orderBy('d.sort_order')
            ->get(['t.id', 't.name', 't.default_remarks']);

        if ($rows->isEmpty() && $programType === 'ncii') {
            $rows = DB::table('requirement_types')->orderBy('sort_order')
                ->get(['id', 'name', 'default_remarks']);
        }

        return $rows->map(fn ($type) => [
            'requirement_type_id' => $type->id,
            'name' => $type->name,
            'is_custom' => false,
            'remarks' => $type->default_remarks,
        ])->values()->all();
    }

    private function refreshInternStatus(Intern $intern): void
    {
        $rows = Requirement::where('intern_id', $intern->id)->get();
        $lacking = $rows->where('status', 'lacking')->count();
        $pending = $rows->where('status', 'pending')->count();

        $intern->overall_status = $lacking === 0 && $pending === 0
            ? 'complete'
            : ($pending > 0 ? 'pending' : 'incomplete');
        $intern->save();
    }

    /**
     * Resolve the selected trainee requirement definitions. A missing key means
     * "use the full catalog"; an explicit empty array means "none".
     */
    private function resolveStudentRequirements(?array $items): array
    {
        if ($items === null) {
            return RequirementType::orderBy('sort_order')
                ->get()
                ->map(fn (RequirementType $type) => [
                    'requirement_type_id' => $type->id,
                    'name' => $type->name,
                    'is_custom' => false,
                    'remarks' => $type->default_remarks,
                ])
                ->all();
        }

        $resolved = [];
        $seen = [];

        foreach ($items as $item) {
            if (is_string($item)) {
                $item = ['name' => $item];
            }
            if (!is_array($item)) {
                continue;
            }

            $typeId = $item['requirement_type_id'] ?? null;
            $name = trim((string) ($item['name'] ?? ''));

            if ($typeId) {
                $type = RequirementType::find($typeId);
                if (!$type) {
                    continue;
                }
                $key = 'type:' . $type->id;
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $resolved[] = [
                    'requirement_type_id' => $type->id,
                    'name' => $type->name,
                    'is_custom' => false,
                    'remarks' => $type->default_remarks,
                ];
                continue;
            }

            if ($name === '') {
                continue;
            }

            $key = 'name:' . mb_strtolower($name);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $resolved[] = [
                'requirement_type_id' => null,
                'name' => $name,
                'is_custom' => true,
                'remarks' => null,
            ];
        }

        return $resolved;
    }

    /**
     * Resolve the selected trainer requirement definitions.
     */
    private function resolveTrainerRequirements(?array $items): array
    {
        if ($items === null) {
            return TrainerRequirementType::orderBy('sort_order')
                ->get()
                ->map(fn (TrainerRequirementType $type) => [
                    'trainer_requirement_type_id' => $type->id,
                    'name' => $type->name,
                    'is_custom' => false,
                    'remarks' => $type->default_remarks,
                ])
                ->all();
        }

        $resolved = [];
        $seen = [];

        foreach ($items as $item) {
            if (is_string($item)) {
                $item = ['name' => $item];
            }
            if (!is_array($item)) {
                continue;
            }

            $typeId = $item['trainer_requirement_type_id'] ?? null;
            $name = trim((string) ($item['name'] ?? ''));

            if ($typeId) {
                $type = TrainerRequirementType::find($typeId);
                if (!$type) {
                    continue;
                }
                $key = 'type:' . $type->id;
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $resolved[] = [
                    'trainer_requirement_type_id' => $type->id,
                    'name' => $type->name,
                    'is_custom' => false,
                    'remarks' => $type->default_remarks,
                ];
                continue;
            }

            if ($name === '') {
                continue;
            }

            $key = 'name:' . mb_strtolower($name);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $resolved[] = [
                'trainer_requirement_type_id' => null,
                'name' => $name,
                'is_custom' => true,
                'remarks' => null,
            ];
        }

        return $resolved;
    }

    private function storeStudentRequirementDefinitions(string $batchNumber, array $definitions): void
    {
        foreach ($definitions as $index => $definition) {
            BatchRequirement::firstOrCreate(
                ['batch_number' => $batchNumber, 'name' => $definition['name']],
                [
                    'requirement_type_id' => $definition['requirement_type_id'],
                    'is_custom' => $definition['is_custom'],
                    'sort_order' => $index + 1,
                ]
            );
        }
    }

    private function storeTrainerRequirementDefinitions(string $batchNumber, array $definitions): void
    {
        foreach ($definitions as $index => $definition) {
            TrainerBatchRequirement::firstOrCreate(
                ['batch_number' => $batchNumber, 'name' => $definition['name']],
                [
                    'trainer_requirement_type_id' => $definition['trainer_requirement_type_id'],
                    'is_custom' => $definition['is_custom'],
                    'sort_order' => $index + 1,
                ]
            );
        }
    }

    private function seedStudentRequirements(Intern $intern, array $definitions): void
    {
        foreach ($definitions as $definition) {
            Requirement::firstOrCreate(
                [
                    'intern_id' => $intern->id,
                    'requirement_name' => $definition['name'],
                ],
                [
                    'requirement_type_id' => $definition['requirement_type_id'],
                    'status' => 'lacking',
                    'remarks' => $definition['remarks'],
                ]
            );
        }
    }

    private function seedTrainerRequirements(Trainer $trainer, array $definitions): void
    {
        foreach ($definitions as $definition) {
            TrainerRequirement::firstOrCreate(
                [
                    'trainer_id' => $trainer->id,
                    'requirement_name' => $definition['name'],
                ],
                [
                    'batch_number' => $trainer->batch_number,
                    'trainer_requirement_type_id' => $definition['trainer_requirement_type_id'],
                    'status' => 'lacking',
                    'remarks' => $definition['remarks'],
                ]
            );
        }
    }

    private function existingTrainerRequirementDefinitions(string $batchNumber): array
    {
        return TrainerBatchRequirement::where('batch_number', $batchNumber)
            ->orderBy('sort_order')
            ->get()
            ->map(fn (TrainerBatchRequirement $definition) => [
                'trainer_requirement_type_id' => $definition->trainer_requirement_type_id,
                'name' => $definition->name,
                'is_custom' => $definition->is_custom,
                'remarks' => null,
            ])
            ->all();
    }

    private function cleanYear(?string $value): ?string
    {
        $year = trim((string) $value);

        return $year === '' ? null : $year;
    }

    /**
     * Create the trainer roster row and, when an email is given, a trainer login
     * account. Returns the new roster row plus the created login email (never
     * the password).
     */
    private function attachTrainer(array $trainer, string $batchNumber): array
    {
        $email = !empty($trainer['email']) ? strtolower(trim($trainer['email'])) : null;
        $profileId = null;
        $created = false;

        if ($email) {
            $profile = Profile::where('email', $email)->first();
            if (!$profile) {
                $profile = Profile::create([
                    'email' => $email,
                    'full_name' => $trainer['full_name'],
                    'password' => self::DEFAULT_TRAINER_PASSWORD,
                    'role' => 'trainer',
                ]);
                $created = true;
            }
            $profileId = $profile->id;
        }

        $trainerRow = Trainer::create([
            'profile_id' => $profileId,
            'full_name' => $trainer['full_name'],
            'email' => $email,
            'specialization' => $trainer['specialization'] ?? null,
            'batch_number' => $batchNumber,
        ]);

        return [
            'trainer' => $trainerRow,
            'account' => $created ? ['email' => $email, 'full_name' => $trainer['full_name']] : null,
        ];
    }

    private function payload($batch, $studentCounts, $trainers, $batchRequirements, $trainerBatchRequirements): array
    {
        $roster = $trainers->where('batch_number', $batch->batch_number);
        $requirements = $batchRequirements->get($batch->batch_number, collect());
        $trainerRequirements = $trainerBatchRequirements->get($batch->batch_number, collect());

        return [
            'batch_number' => $batch->batch_number,
            'school_year' => $batch->school_year ?? null,
            'batch_type' => $batch->batch_type ?? 'student',
            'batch_name' => $batch->batch_name,
            'department' => $batch->department,
            'program_type' => $batch->program_type ?? null,
            'program_code' => $batch->program_code ?? null,
            'program_name' => $batch->program_name ?? null,
            'program_department' => $batch->program_department ?? null,
            'year_level' => $batch->year_level ?? null,
            'schedule_status' => $batch->schedule_status ?? null,
            'assigned_trainer' => $batch->assigned_trainer ?? ($roster->first()->full_name ?? null),
            'total_students' => (int) ($studentCounts[$batch->batch_number] ?? 0),
            'total_trainers' => $roster->count(),
            'requirements' => $requirements->map(fn ($requirement) => [
                'id' => $requirement->id,
                'requirement_type_id' => $requirement->requirement_type_id,
                'name' => $requirement->name,
                'is_custom' => (bool) $requirement->is_custom,
                'sort_order' => $requirement->sort_order,
            ])->values()->all(),
            'trainer_requirements' => $trainerRequirements->map(fn ($requirement) => [
                'id' => $requirement->id,
                'trainer_requirement_type_id' => $requirement->trainer_requirement_type_id,
                'name' => $requirement->name,
                'is_custom' => (bool) $requirement->is_custom,
                'sort_order' => $requirement->sort_order,
            ])->values()->all(),
        ];
    }
}
