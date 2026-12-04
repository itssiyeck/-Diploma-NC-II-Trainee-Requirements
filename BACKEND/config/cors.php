<?php

/*
|--------------------------------------------------------------------------
| Cross-Origin Resource Sharing (CORS)
|--------------------------------------------------------------------------
|
| The frontend is deployed to Vercel and calls this local Laravel API through
| an ngrok HTTPS tunnel, so those requests are cross-origin.
|
| CORS_ALLOWED_ORIGINS is a comma-separated allowlist, for example:
|   CORS_ALLOWED_ORIGINS=https://my-portal.vercel.app
|
| It defaults to "*" so the current local/Laragon behavior keeps working.
| Authentication is bearer-token based (see App\Support\ApiAuth), not cookie
| based, so credentials are intentionally NOT supported.
|
*/

$origins = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('CORS_ALLOWED_ORIGINS', '*'))
)));

return [

    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => $origins ?: ['*'],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    // Cache preflight responses for a day to reduce OPTIONS round-trips.
    'max_age' => 86400,

    'supports_credentials' => false,

];
