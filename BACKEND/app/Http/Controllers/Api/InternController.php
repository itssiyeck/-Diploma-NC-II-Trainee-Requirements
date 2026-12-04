<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Requirement;
use App\Models\RequirementType;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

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
            'email' => $intern->email,
            'department' => $intern->department,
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
            'email' => 'nullable|email|max:255',
            'department' => 'nullable|string|max:255',
            'overall_status' => 'sometimes|in:complete,incomplete,pending',
        ]);

        $intern = Intern::create($validated);

        $types = RequirementType::orderBy('sort_order')->get();

        foreach ($types as $type) {
            Requirement::create([
                'intern_id' => $intern->id,
                'requirement_type_id' => $type->id,
                'requirement_name' => $type->name,
                'status' => 'lacking',
                'remarks' => $type->default_remarks,
            ]);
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
            'department' => 'sometimes|nullable|string|max:255',
            'email' => 'sometimes|nullable|email',
            'overall_status' => 'sometimes|in:complete,incomplete,pending',
        ]);

        $intern->update($validated);

        return response()->json([
            'message' => 'Intern credentials updated successfully.',
            'intern' => $intern
        ]);
    }
}
