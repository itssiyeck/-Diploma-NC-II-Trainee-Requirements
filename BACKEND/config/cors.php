<?php

/*
|--------------------------------------------------------------------------
| Cross-Origin Resource Sharing (CORS)
|--------------------------------------------------------------------------
|
| The portal is deployed as a static site on Vercel and calls this API from a
| different origin, so those requests are cross-origin.
|
| Defaults below cover the production deployment, Vercel preview URLs, and
| local development. Override without touching code by setting
| CORS_ALLOWED_ORIGINS to a comma-separated allowlist, for example:
|
|   CORS_ALLOWED_ORIGINS=https://km100portal.vercel.app,https://my-tunnel.ngrok-free.app
|
| Use CORS_ALLOWED_ORIGINS=* to restore the previous wide-open behaviour
| (useful when testing from a LAN IP or another machine).
|
| Authentication is bearer-token based (see App\Support\ApiAuth), not cookie
| based, so credentials are intentionally NOT supported.
|
*/

$configured = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))
)));

// "null" is the literal origin sent by pages opened from file://.
$defaults = [
    'https://km100portal.vercel.app',
    'null',
];

$patterns = [];

if ($configured) {
    $origins = $configured;
} else {
    $origins = $defaults;

    // Preview deployments, e.g. km100portal-git-main-team.vercel.app.
    $patterns[] = '#^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$#i';

    // Local dev servers on any port (Live Server, artisan serve, MAMP...).
    $patterns[] = '#^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$#i';
}

return [

    // api/documents/* carries the scan files the static portal opens, and
    // documents/* + storage/* cover files served straight from public/.
    'paths' => ['api/*', 'documents/*', 'storage/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => $origins,

    'allowed_origins_patterns' => $patterns,

    // Includes Authorization, Content-Type and ngrok-skip-browser-warning.
    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    // Cache preflight responses for a day to reduce OPTIONS round-trips.
    'max_age' => 86400,

    'supports_credentials' => false,

];
