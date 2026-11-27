<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Requirement;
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

        $intern = Intern::with('requirements')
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

        $lacking = $intern->requirements->where('status', 'lacking')->count();
        $pending = $intern->requirements->where('status', 'pending')->count();
        $submitted = $intern->requirements->where('status', 'submitted')->count();

        $internData = [
            'id' => $intern->id,
            'full_name' => $intern->full_name,
            'batch_number' => $intern->batch_number,
            'student_id' => $intern->student_id,
            'email' => $intern->email,
            'department' => $intern->department,
            'overall_status' => $intern->overall_status,
            'lacking_count' => $lacking,
            'pending_count' => $pending,
            'submitted_count' => $submitted,
            'requirements' => $intern->requirements->map(function ($req) {
                return [
                    'id' => $req->id,
                    'name' => $req->requirement_name,
                    'status' => $req->status,
                    'remarks' => $req->remarks,
                    'document_url' => $req->document_url,
                    'scanned_at' => $req->scanned_at ? $req->scanned_at->format('M d, Y') : null,
                ];
            }),
        ];

        return response()->json([
            'found' => true,
            'data' => $internData
        ]);
    }

    /**
     * List all interns, optionally filtered by batch
     */
    public function index(Request $request): JsonResponse
    {
        $query = Intern::with('requirements');

        if ($request->has('batch') && !empty($request->query('batch'))) {
            $query->where('batch_number', 'LIKE', '%' . $request->query('batch') . '%');
        }

        $interns = $query->orderBy('batch_number')->orderBy('full_name')->get();

        return response()->json($interns);
    }

    /**
     * Create a new intern
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'full_name' => 'required|string|max:255',
            'batch_number' => 'required|string|max:50',
            'student_id' => 'nullable|string|max:50',
            'email' => 'nullable|email|max:255',
            'department' => 'nullable|string|max:255',
            'overall_status' => 'sometimes|in:complete,incomplete,pending',
        ]);

        $intern = Intern::create($validated);

        $isSmaw = str_contains(strtolower($validated['department'] ?? ''), 'smaw');
        $medicalReq = $isSmaw 
            ? 'Medical Certificate & Chest X-RAY for SMAW'
            : 'Medical Certificate for BPP, Driving & CSS NCII';
        $medicalRemarks = $isSmaw
            ? 'Medical Certificate and Chest X-RAY are mandatory for SMAW welding trainees. Submit clinic findings.'
            : 'Standard Medical Certificate required for BPP, Driving, and CSS NCII trainees. Submit physician clearance.';

        $defaultRequirements = [
            ['name' => 'Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)', 'remarks' => 'Official NSO/PSA copy required. (For married women, submit Marriage Certificate)'],
            ['name' => 'Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137', 'remarks' => 'Submit either Transcript of Records (TOR), Diploma, ALS Certificate, Form 138, or Form 137.'],
            ['name' => 'Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)', 'remarks' => '4 pcs passport-sized photos with white background, collar, nametag, and signature.'],
            ['name' => 'Barangay Certificate', 'remarks' => 'Current valid Barangay Certificate/Clearance of residency required.'],
            ['name' => $medicalReq, 'remarks' => $medicalRemarks],
            ['name' => 'Long Brown Envelope (1pc) & Long White Folder (1pc)', 'remarks' => 'Submit 1 pc Long Brown Envelope and 1 pc Long White Folder for document archiving.']
        ];

        foreach ($defaultRequirements as $item) {
            Requirement::create([
                'intern_id' => $intern->id,
                'requirement_name' => $item['name'],
                'status' => 'lacking',
                'remarks' => $item['remarks']
            ]);
        }

        $intern->load('requirements');

        return response()->json([
            'message' => 'Intern registered successfully.',
            'intern' => $intern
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
