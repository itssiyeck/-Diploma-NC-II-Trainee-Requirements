<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
| Serves the KM100 OJT Document Management Portal frontend directly
| when accessing http://127.0.0.1:8000 or http://localhost:8000
|--------------------------------------------------------------------------
*/

Route::get('/', function () {
    $indexPath = base_path('../FRONTEND/index.html');
    if (file_exists($indexPath)) {
        return response()->file($indexPath, [
            'Cache-Control' => 'no-store, no-cache, must-revalidate, max-age=0',
            'Pragma' => 'no-cache',
            'Expires' => 'Sun, 02 Jan 1990 00:00:00 GMT'
        ]);
    }
    return response()->json([
        'message' => 'KM100 OJT Laravel API Server',
        'status' => 'Frontend index.html not found in public directory.'
    ], 404);
});

// Fallback: Support SPA routes and direct client links, while returning JSON for /api routes
Route::fallback(function (Request $request) {
    if ($request->is('api/*')) {
        return response()->json(['error' => 'API endpoint not found.'], 404);
    }
    $indexPath = base_path('../FRONTEND/index.html');
    if (file_exists($indexPath)) {
        return response()->file($indexPath, [
            'Cache-Control' => 'no-store, no-cache, must-revalidate, max-age=0',
            'Pragma' => 'no-cache',
            'Expires' => 'Sun, 02 Jan 1990 00:00:00 GMT'
        ]);
    }
    return response()->json(['error' => 'Resource not found.'], 404);
});
