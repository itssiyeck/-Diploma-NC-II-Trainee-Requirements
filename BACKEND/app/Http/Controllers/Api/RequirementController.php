<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Requirement;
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
     * Create a new requirement for an intern
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'intern_id' => 'required|string|exists:interns,id',
            'requirement_name' => 'required|string|max:255',
            'status' => 'sometimes|in:submitted,pending,lacking',
            'remarks' => 'sometimes|nullable|string',
            'document_url' => 'sometimes|nullable|string',
        ]);

        if ($denied = $this->authorizeInternAccess($request, $validated['intern_id'])) {
            return $denied;
        }

        if (isset($validated['status']) && $validated['status'] === 'submitted') {
            $validated['scanned_at'] = now();
        }

        $req = Requirement::create($validated);

        return response()->json([
            'message' => 'Requirement created successfully.',
            'requirement' => $req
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

        return response()->json([
            'message' => 'Requirement updated successfully.',
            'requirement' => $req
        ]);
    }

    /**
     * Delete a requirement
     */
    public function destroy(string $id): JsonResponse
    {
        $req = Requirement::find($id);

        if (!$req) {
            return response()->json(['error' => 'Requirement not found'], 404);
        }

        if ($denied = $this->authorizeInternAccess($request, (string) $req->intern_id)) {
            return $denied;
        }

        $req->delete();

        return response()->json([
            'message' => 'Requirement deleted successfully.'
        ]);
    }
}
