<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Profile;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class AuthController extends Controller
{
    /**
     * User / Admin Login
     */
    public function login(Request $request): JsonResponse
    {
        $email = trim(strtolower($request->input('email', '')));
        $password = trim($request->input('password', ''));

        if (empty($email) || empty($password)) {
            return response()->json(['error' => 'Email and password are required.'], 400);
        }

        $profile = Profile::where('email', $email)->first();

        if (!$profile || $profile->password !== $password) {
            return response()->json(['error' => 'Invalid credentials.'], 401);
        }

        return response()->json([
            'message' => 'Login successful',
            'user' => [
                'id' => $profile->id,
                'email' => $profile->email,
                'full_name' => $profile->full_name,
                'role' => $profile->role,
                'is_admin' => ($profile->role === 'admin'),
            ]
        ]);
    }

    /**
     * User Registration / Upsert
     */
    public function signup(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => 'required|email',
            'full_name' => 'required|string|max:255',
            'password' => 'required|string|min:4',
            'role' => 'sometimes|in:admin,user',
        ]);

        $validated['email'] = strtolower(trim($validated['email']));
        $validated['role'] = $validated['role'] ?? 'user';

        $profile = Profile::updateOrCreate(
            ['email' => $validated['email']],
            $validated
        );

        return response()->json([
            'message' => 'Account registered successfully',
            'user' => [
                'id' => $profile->id,
                'email' => $profile->email,
                'full_name' => $profile->full_name,
                'role' => $profile->role,
            ]
        ], 201);
    }

    /**
     * Change Password
     */
    public function changePassword(Request $request): JsonResponse
    {
        $userId = $request->input('user_id');
        $email = trim(strtolower($request->input('email', '')));
        $currentPassword = $request->input('current_password');
        $newPassword = $request->input('new_password');

        if (empty($newPassword)) {
            return response()->json(['error' => 'New password cannot be empty.'], 400);
        }

        $profile = null;
        if (!empty($userId)) {
            $profile = Profile::find($userId);
        }
        if (!$profile && !empty($email)) {
            $profile = Profile::where('email', $email)->first();
        }

        if (!$profile) {
            return response()->json(['error' => 'User profile not found.'], 404);
        }

        if (!empty($currentPassword) && $profile->password !== $currentPassword) {
            return response()->json(['error' => 'Current password does not match.'], 400);
        }

        $profile->password = $newPassword;
        $profile->save();

        return response()->json([
            'message' => 'Password updated successfully.'
        ]);
    }

    /**
     * Reset / Forgot Password
     */
    public function resetPassword(Request $request): JsonResponse
    {
        $email = trim(strtolower($request->input('email', '')));
        $newPassword = trim($request->input('new_password', ''));

        if (empty($email)) {
            return response()->json(['error' => 'Registered email is required.'], 400);
        }

        if (empty($newPassword) || strlen($newPassword) < 4) {
            return response()->json(['error' => 'New password must be at least 4 characters.'], 400);
        }

        $profile = Profile::where('email', $email)->first();

        // If not in profiles yet, check interns table by email and provision
        if (!$profile) {
            $intern = \App\Models\Intern::where('email', $email)->first();
            if ($intern) {
                $profile = Profile::firstOrCreate(
                    ['email' => $email],
                    [
                        'id' => (string) \Illuminate\Support\Str::uuid(),
                        'full_name' => $intern->full_name,
                        'password' => $newPassword,
                        'role' => 'user'
                    ]
                );
            }
        }

        if (!$profile) {
            return response()->json(['error' => 'No account found matching this email address.'], 404);
        }

        $profile->password = $newPassword;
        $profile->save();

        return response()->json([
            'message' => 'Password reset successful! You can now sign in with your new password.',
            'email' => $profile->email,
            'full_name' => $profile->full_name
        ]);
    }
}
