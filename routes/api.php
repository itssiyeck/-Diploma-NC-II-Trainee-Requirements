<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;
use App\Http\Controllers\Api\InternController;
use App\Http\Controllers\Api\RequirementController;
use App\Http\Controllers\Api\AuthController;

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
        'status' => 'ok',
        'backend' => 'Laragon / Laravel',
        'database' => $dbStatus,
        'interns_count' => $internsCount,
        'requirements_count' => $requirementsCount,
        'profiles_count' => $profilesCount,
        'timestamp' => now()->toIso8601String()
    ]);
});

// Batch & student structure file route
Route::get('/batches', function () {
    $filePath = base_path('database/data/students_by_batch.json');
    if (file_exists($filePath)) {
        return response()->file($filePath, ['Content-Type' => 'application/json']);
    }
    return response()->json(['error' => 'Batch data file not found'], 404);
});

// Trainee / Intern routes
Route::get('/interns/search', [InternController::class, 'search']);
Route::get('/interns', [InternController::class, 'index']);
Route::post('/interns', [InternController::class, 'store']);
Route::put('/interns/{id}', [InternController::class, 'update']);

// Requirement routes
Route::post('/requirements', [RequirementController::class, 'store']);
Route::put('/requirements/{id}', [RequirementController::class, 'update']);
Route::delete('/requirements/{id}', [RequirementController::class, 'destroy']);

// Auth routes
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/signup', [AuthController::class, 'signup']);
Route::post('/auth/change-password', [AuthController::class, 'changePassword']);
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword']);
