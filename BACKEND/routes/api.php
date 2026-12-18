<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;
use App\Models\DocumentFile;
use Illuminate\Support\Str;
use App\Http\Controllers\Api\BatchController;
use App\Http\Controllers\Api\InternController;
use App\Http\Controllers\Api\RequirementController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\ProgramController;

/*
|--------------------------------------------------------------------------
| API Routes for KM100 OJT Document Management Portal
| Powered by Laragon / Laravel (MySQL: ojt_db)
|--------------------------------------------------------------------------
*/

// Health check & DB connection probe
Route::get('/health', function () {
    try {
        DB::connection()->getPdo();
        $internsCount = DB::table('interns')->count();
        $requirementsCount = DB::table('requirements')->count();
        $profilesCount = DB::table('profiles')->count();
        $dbStatus = 'Connected to Laragon MySQL (ojt_db)';
    } catch (\Exception $e) {
        $dbStatus = 'Connection error: ' . $e->getMessage();
        $internsCount = 0;
        $requirementsCount = 0;
        $profilesCount = 0;
    }

    return response()->json([
        // "ok" is kept because the portal UI checks for it exactly. The
        // message field is additive for humans/tunnel smoke tests.
        'status' => 'ok',
        'message' => 'Laravel backend is connected.',
        'backend' => 'Laragon / Laravel',
        'database' => $dbStatus,
        'interns_count' => $internsCount,
        'requirements_count' => $requirementsCount,
        'profiles_count' => $profilesCount,
        'timestamp' => now()->toIso8601String()
    ]);
});

// Institutional catalog: diploma tracks, departments and requirement presets.
Route::get('/programs', [ProgramController::class, 'index']);

// The seven prescribed requirement types, read live from MySQL.
Route::get('/requirement-types', function () {
    return response()->json(
        DB::table('requirement_types')
            ->orderBy('sort_order')
            ->get(['id', 'slug', 'name', 'sort_order', 'default_remarks'])
    );
});

// Batch registry + live counts, read live from MySQL. The dropdowns in the
// portal and the sign-up form load their options from this endpoint.
Route::get('/batches', [BatchController::class, 'index']);

// Create a new student/trainee batch or trainer roster (Super Admin only).
Route::post('/batches', [BatchController::class, 'store']);

// Issue / update the prescribed checklist for existing batches (Admin only).
Route::put('/batches/requirements', [BatchController::class, 'updateRequirements']);

// Trainer roster (read) and assigning a trainer to a batch (Super Admin only).
Route::get('/trainers', [BatchController::class, 'trainers']);
Route::post('/trainers', [BatchController::class, 'storeTrainer']);

// Suggested trainer document catalog + per-trainer compliance updates.
Route::get('/trainer-requirement-types', [BatchController::class, 'trainerRequirementTypes']);
Route::put('/trainer-requirements/{id}', [BatchController::class, 'updateTrainerRequirement']);

// Serve stored student/trainer scans (public/documents or storage/app/public).
// The Vercel portal requests these as <API_BASE>/api/documents/...
Route::get('/documents/{path?}', [DocumentController::class, 'show'])
    ->where('path', '.*');

// Store an uploaded scan and return the relative path saved in document_url.
Route::post('/uploads', function (\Illuminate\Http\Request $request) {
    $request->validate([
        'file' => 'required|file|max:20480|mimes:jpg,jpeg,png,webp,gif,pdf',
    ]);

    $file = $request->file('file');
    $folder = 'documents/uploads/' . now()->format('Ymd');
    $target = public_path($folder);

    if (!is_dir($target) && !mkdir($target, 0775, true) && !is_dir($target)) {
        return response()->json(['error' => 'Could not create upload directory.'], 500);
    }

    $name = Str::uuid() . '.' . strtolower($file->getClientOriginalExtension() ?: 'bin');
    $file->move($target, $name);

    $relative = preg_replace('#^documents/#i', '', ltrim($folder . '/' . $name, '/'));
    $movedPath = $target . DIRECTORY_SEPARATOR . $name;

    DocumentFile::updateOrCreate(
        ['path' => $relative],
        [
            'disk_path' => $folder . '/' . $name,
            'size' => is_file($movedPath) ? filesize($movedPath) : null,
            'mime' => $file->getMimeType(),
            'sha256' => is_file($movedPath) ? (@hash_file('sha256', $movedPath) ?: null) : null,
        ]
    );

    return response()->json([
        'url' => $folder . '/' . $name,
    ], 201);
});

// Forgot Password (Gmail SMTP OTP)
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);
Route::post('/auth/reset-password-otp', [AuthController::class, 'resetPasswordWithOtp']);

// Trainee / Intern routes
Route::get('/interns/search', [InternController::class, 'search']);
Route::get('/interns', [InternController::class, 'index']);
Route::post('/interns', [InternController::class, 'store']);
Route::put('/interns/{id}', [InternController::class, 'update']);
// Permanently delete an enrolled student record and its related rows (Super Admin only).
Route::delete('/interns/{id}', [InternController::class, 'destroy']);

// Requirement routes
Route::post('/requirements', [RequirementController::class, 'store']);
Route::put('/requirements/{id}', [RequirementController::class, 'update']);
// Permanently delete a requirement / submission row (Super Admin only).
Route::delete('/requirements/{id}', [RequirementController::class, 'destroy']);

// Admin / Super Admin approval of a PENDING upload.
Route::post('/requirements/{id}/review', [RequirementController::class, 'review']);

// Student withdrawal of a still-PENDING upload.
Route::delete('/requirements/{id}/pending-upload', [RequirementController::class, 'deletePending']);

// Admin inbox + trainee approval notices, stored in ojt_db.
Route::get('/notifications', [NotificationController::class, 'index']);
Route::get('/intern-notifications', [NotificationController::class, 'mine']);
Route::put('/notifications/{id}/read', [NotificationController::class, 'markRead']);

// Auth routes
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/signup', [AuthController::class, 'signup']);
Route::post('/auth/change-password', [AuthController::class, 'changePassword']);
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword']);
