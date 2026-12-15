<?php

namespace App\Support;

use App\Models\Profile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Resolves the bearer token issued at login back to its profiles row. The
 * portal is a single-page app, so the token is the only credential sent on
 * privileged requests.
 */
class ApiAuth
{
    public static function user(Request $request): ?Profile
    {
        $token = $request->bearerToken();
        if (!$token) {
            return null;
        }

        $row = DB::table('api_tokens')->where('token', $token)->first();
        if (!$row) {
            return null;
        }

        if ($row->expires_at && now()->greaterThan($row->expires_at)) {
            DB::table('api_tokens')->where('id', $row->id)->delete();
            return null;
        }

        return Profile::find($row->profile_id);
    }

    public static function superAdmin(Request $request): ?Profile
    {
        $user = self::user($request);

        return ($user && $user->role === 'super_admin') ? $user : null;
    }

    public static function admin(Request $request): ?Profile
    {
        $user = self::user($request);

        return ($user && in_array($user->role, ['super_admin', 'admin'], true)) ? $user : null;
    }
}
