<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Intern;
use App\Models\Notification;
use App\Models\Profile;
use App\Support\ApiAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin inbox + trainee approval notices, stored in ojt_db. These rows used to
 * live only in the browser snapshot; every portal role now reads the same
 * records through this controller.
 */
class NotificationController extends Controller
{
    /**
     * Admin / Super Admin inbox. Upload rows stay until reviewed, so the queue
     * shows unread first and then the newest history.
     */
    public function index(Request $request): JsonResponse
    {
        if (!ApiAuth::admin($request)) {
            return response()->json(['error' => 'Forbidden: an Administrator session is required.'], 403);
        }

        $rows = Notification::whereIn('type', ['requirement_upload', 'requirement_returned', 'system'])
            ->orderByRaw('read_at IS NULL DESC')
            ->orderByDesc('created_at')
            ->limit(200)
            ->get();

        return response()->json($rows->map(fn (Notification $row) => $this->payload($row))->values());
    }

    /**
     * Notices addressed to one student/trainee. `owner` is the signed-in email
     * or profile id, matching the portal's existing call signature.
     */
    public function mine(Request $request): JsonResponse
    {
        $owner = trim((string) $request->query('owner', ''));

        if ($owner === '') {
            return response()->json([]);
        }

        $internIds = Intern::whereRaw('LOWER(email) = ?', [mb_strtolower($owner)])
            ->orWhere('id', $owner)
            ->pluck('id')
            ->all();

        $profileIds = Profile::whereRaw('LOWER(email) = ?', [mb_strtolower($owner)])
            ->orWhere('id', $owner)
            ->pluck('id')
            ->all();

        $rows = Notification::where(function ($query) use ($internIds, $profileIds) {
            if ($internIds) {
                $query->whereIn('intern_id', $internIds);
            }
            if ($profileIds) {
                $query->orWhereIn('profile_id', $profileIds);
            }
        })
            ->orderByDesc('created_at')
            ->limit(100)
            ->get();

        return response()->json($rows->map(fn (Notification $row) => $this->payload($row))->values());
    }

    public function markRead(Request $request, string $id): JsonResponse
    {
        $row = Notification::find($id);
        if (!$row) {
            return response()->json(['error' => 'Notification not found.'], 404);
        }

        $row->read_at = now();
        $row->save();

        return response()->json(['message' => 'Notification marked as read.', 'notification' => $this->payload($row)]);
    }

    private function payload(Notification $row): array
    {
        $meta = is_array($row->meta) ? $row->meta : [];

        return [
            'student_name' => $meta['intern_name'] ?? null,
            'batch_number' => $meta['batch_number'] ?? null,
            'student_id' => $meta['student_id'] ?? null,
            'meta' => $row->meta,
            'id' => $row->id,
            'profile_id' => $row->profile_id,
            'intern_id' => $row->intern_id,
            'type' => $row->type,
            'title' => $row->title,
            'message' => $row->message,
            'requirement_id' => $row->requirement_id,
            'requirement_name' => $row->requirement_name,
            'document_url' => $row->document_url,
            'requirement_status' => $row->requirement_status,
            'decision' => $row->decision,
            'reviewed_by' => $row->reviewed_by,
            'reviewed_at' => optional($row->reviewed_at)->toIso8601String(),
            'read' => $row->read_at !== null,
            'read_at' => optional($row->read_at)->toIso8601String(),
            'created_at' => optional($row->created_at)->toIso8601String(),
        ];
    }
}
