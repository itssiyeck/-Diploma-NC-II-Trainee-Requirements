<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Profile;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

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

        // Issue the bearer token privileged endpoints verify against ojt_db.
        $token = Str::random(60);
        DB::table('api_tokens')->where('profile_id', $profile->id)->delete();
        DB::table('api_tokens')->insert([
            'profile_id' => $profile->id,
            'token' => $token,
            'expires_at' => now()->addDays(7),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $isAdmin = in_array($profile->role, ['admin', 'super_admin'], true);

        return response()->json([
            'message' => 'Login successful',
            'token' => $token,
            'user' => [
                'id' => $profile->id,
                'email' => $profile->email,
                'full_name' => $profile->full_name,
                'role' => $profile->role,
                'is_admin' => $isAdmin,
                'is_super_admin' => ($profile->role === 'super_admin'),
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
        ]);

        $validated['email'] = strtolower(trim($validated['email']));

        // Self-registration is Student/Trainee only: it can never create an
        // administrator, and it never overwrites an existing account.
        if (Profile::where('email', $validated['email'])->exists()) {
            return response()->json(['error' => 'An account with this email already exists. Please log in.'], 409);
        }

        $validated['role'] = 'user';

        $profile = Profile::create($validated);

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

    /**
     * Send 6-digit OTP to registered Gmail address via Gmail SMTP
     */
    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => 'required|email']);
        $email = strtolower(trim($request->input('email')));

        $profile = Profile::whereRaw('LOWER(email) = ?', [$email])->first();
        if (!$profile) {
            return response()->json(['error' => 'No registered account found with that Gmail address.'], 404);
        }

        $otp = (string) random_int(100000, 999999);

        \Illuminate\Support\Facades\DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $email],
            ['token' => \Illuminate\Support\Facades\Hash::make($otp), 'created_at' => now()]
        );

        try {
            \Illuminate\Support\Facades\Mail::raw(
                "Hello {$profile->full_name},\n\nYour KM100 Requirements Portal password reset OTP is: {$otp}\n\nThis code expires in 15 minutes.",
                function ($message) use ($email) {
                    $message->to($email)->subject('KM100 Portal - Password Reset OTP');
                }
            );
        } catch (\Throwable $e) {
            return response()->json([
                'error' => 'Failed to send OTP via Gmail SMTP. Please verify MAIL_USERNAME and MAIL_PASSWORD in BACKEND/.env.',
                'details' => $e->getMessage()
            ], 500);
        }

        return response()->json([
            'message' => 'A 6-digit OTP has been sent to ' . $email . '. Please check your inbox.'
        ]);
    }

    /**
     * Verify OTP and update password in MySQL (ojt_db)
     */
    public function resetPasswordWithOtp(Request $request): JsonResponse
    {
        $request->validate([
            'email' => 'required|email',
            'otp' => 'required|string|size:6',
            'password' => 'required|string|min:6',
        ]);

        $email = strtolower(trim($request->input('email')));
        $otp = trim($request->input('otp'));

        $record = \Illuminate\Support\Facades\DB::table('password_reset_tokens')->where('email', $email)->first();
        if (!$record || !\Illuminate\Support\Facades\Hash::check($otp, $record->token)) {
            return response()->json(['error' => 'Invalid OTP code.'], 422);
        }

        if (now()->diffInMinutes($record->created_at) > 15) {
            return response()->json(['error' => 'OTP code has expired. Please request a new one.'], 422);
        }

        $profile = Profile::whereRaw('LOWER(email) = ?', [$email])->first();
        if (!$profile) {
            return response()->json(['error' => 'Account not found.'], 404);
        }

        $profile->password = \Illuminate\Support\Facades\Hash::make($request->input('password'));
        $profile->save();

        \Illuminate\Support\Facades\DB::table('password_reset_tokens')->where('email', $email)->delete();

        return response()->json([
            'message' => 'Password updated successfully! You can now sign in with your new password.'
        ]);
    }
}
