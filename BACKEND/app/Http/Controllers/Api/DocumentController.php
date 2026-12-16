<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DocumentFile;
use Illuminate\Http\Request;

/**
 * Serves stored student/trainer scans to the static portal.
 *
 * ojt_db stores relative paths such as
 * "documents/Batch-RQM49-0019/ANDO%20ALYSSA%20FAITH/Image_00001.jpg".
 * Those files live in this backend's public/documents folder (a junction to
 * FRONTEND/documents during local development) or in storage/app/public.
 *
 * The route is mounted under /api/documents/{path} (see routes/api.php) so the
 * api/* CORS middleware applies and the SPA on Vercel can read it, and so the
 * request is always handled by Laravel instead of the web server short-circuiting
 * to a static file without CORS/Content-Type headers.
 */
class DocumentController extends Controller
{
    /** Extensions this endpoint may serve. */
    private const ALLOWED_EXTENSIONS = [
        'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff',
        'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt',
    ];

    private const MIME_TYPES = [
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
        'gif' => 'image/gif',
        'bmp' => 'image/bmp',
        'tif' => 'image/tiff',
        'tiff' => 'image/tiff',
        'pdf' => 'application/pdf',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'txt' => 'text/plain; charset=UTF-8',
    ];

    public function show(Request $request, string $path = '')
    {
        $relative = $this->normalisePath($path);

        if ($relative === null) {
            return response()->json([
                'error' => 'Invalid document path.',
                'requested_path' => $path,
            ], 400);
        }

        $extension = strtolower(pathinfo($relative, PATHINFO_EXTENSION));
        if (!in_array($extension, self::ALLOWED_EXTENSIONS, true)) {
            return response()->json([
                'error' => 'This file type is not served by the document endpoint.',
                'requested_path' => $relative,
                'extension' => $extension,
            ], 415);
        }

        $file = $this->locate($relative);

        if ($file === null) {
            $file = $this->locateFromIndex($relative);
        }

        if ($file === null) {
            return response()->json([
                'error' => 'Document not found on the backend.',
                'requested_path' => $relative,
                'searched_roots' => $this->roots(),
            ], 404);
        }

        $headers = [
            'Content-Type' => $this->mimeType($file, $extension),
            'Content-Disposition' => 'inline; filename="'.basename($file).'"',
            'Cache-Control' => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
            // Explicit CORS response for direct hits; the api/* middleware adds it
            // too, and duplicate identical values are harmless.
            'Access-Control-Allow-Origin' => $this->allowedOrigin($request),
            'Access-Control-Allow-Methods' => 'GET, HEAD, OPTIONS',
        ];

        return response()->file($file, $headers);
    }

    /**
     * Turn a route path into a relative filesystem path, or null when unsafe.
     */
    private function normalisePath(string $path): ?string
    {
        $path = rawurldecode($path);
        $path = str_replace('\\', '/', $path);

        if ($path === '' || str_contains($path, "\0")) {
            return null;
        }

        // Accept both /api/documents/Batch-... and /api/documents/documents/Batch-...
        $path = preg_replace('#^documents/#i', '', $path);

        $segments = [];
        foreach (explode('/', $path) as $segment) {
            if ($segment === '' || $segment === '.') {
                continue;
            }
            if ($segment === '..') {
                return null;
            }
            $segments[] = $segment;
        }

        return $segments ? implode(DIRECTORY_SEPARATOR, $segments) : null;
    }

    /**
     * Directories that may contain stored scans, in lookup order.
     */
    private function roots(): array
    {
        $roots = [
            public_path('documents'),
            storage_path('app/public/documents'),
            storage_path('app/public'),
        ];

        return array_values(array_filter($roots, static fn ($root) => is_dir($root)));
    }

    private function locate(string $relative): ?string
    {
        foreach ($this->roots() as $root) {
            $candidate = realpath($root.DIRECTORY_SEPARATOR.$relative);
            $realRoot = realpath($root);

            if ($candidate === false || $realRoot === false) {
                continue;
            }

            $prefix = rtrim(strtolower($realRoot), '\\/').DIRECTORY_SEPARATOR;

            if (is_file($candidate) && str_starts_with(strtolower($candidate), $prefix)) {
                return $candidate;
            }
        }

        return null;
    }

    /**
     * Resolve a stored scan through the document_files index.
     */
    private function locateFromIndex(string $relative): ?string
    {
        $key = str_replace('\\', '/', $relative);
        $row = DocumentFile::where('path', $key)->first();

        if (!$row) {
            return null;
        }

        $diskPath = str_replace('\\', '/', (string) $row->disk_path);
        $diskPath = ltrim(preg_replace('#^documents/#i', '', $diskPath), '/');

        foreach ([
            public_path('documents/' . $diskPath),
            storage_path('app/public/documents/' . $diskPath),
            storage_path('app/public/' . $diskPath),
        ] as $candidate) {
            $real = realpath($candidate);
            if ($real !== false && is_file($real)) {
                return $real;
            }
        }

        return null;
    }

    private function mimeType(string $file, string $extension): string
    {
        if (function_exists('mime_content_type')) {
            $detected = @mime_content_type($file);
            if (is_string($detected) && $detected !== '' && $detected !== 'application/octet-stream') {
                return $detected;
            }
        }

        return self::MIME_TYPES[$extension] ?? 'application/octet-stream';
    }

    /**
     * Echo back the caller's origin when it is allowed, otherwise the public site.
     */
    private function allowedOrigin(Request $request): string
    {
        $origin = (string) $request->headers->get('Origin', '');
        $configured = array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))
        )));

        $allowed = $configured ?: ['https://km100portal.vercel.app'];

        if ($origin === '') {
            return $allowed[0];
        }

        foreach ($allowed as $entry) {
            if ($entry === '*' || strcasecmp($entry, $origin) === 0) {
                return $entry === '*' ? '*' : $origin;
            }
        }

        if (preg_match('#^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$#i', $origin)
            || preg_match('#^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$#i', $origin)) {
            return $origin;
        }

        return $allowed[0];
    }
}
