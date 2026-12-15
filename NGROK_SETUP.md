# ngrok Setup — Vercel Frontend → Local Laravel → Local MySQL

This guide connects a **static frontend deployed on Vercel** to a **Laravel 11
backend running locally in Laragon**, through an ngrok HTTPS tunnel. MySQL is
never exposed.

```
Vercel (static FRONTEND/)
        │  HTTPS fetch  →  https://<ngrok-host>/api/*
        ▼
ngrok HTTPS tunnel  (ngrok http 8000)
        │
        ▼
Laravel 11 on 0.0.0.0:8000   (php artisan serve)
        │  local TCP only
        ▼
MySQL  ojt_db  @ 127.0.0.1:3306   ← NOT tunneled
```

Project facts this guide relies on:

- Frontend: `FRONTEND/index.html` (React 18 UMD + Babel, no bundler).
- Backend: Laravel **11.57.1**, API routes in `BACKEND/routes/api.php`, prefix `/api`.
- Auth: custom **bearer token** (`api_tokens` table, 7-day expiry). Not Sanctum cookies.
- CORS: `BACKEND/config/cors.php` allows `https://km100portal.vercel.app`,
  Vercel preview URLs and localhost by default; bearer auth, no credentials.

---

## 1. Required installations

| Tool | Why | Check |
|---|---|---|
| Laragon (PHP + MySQL) | Runs Laravel and `ojt_db` | `php -v`, MySQL running in Laragon |
| Composer | Already installed (`BACKEND/vendor` exists) | `composer -V` |
| Node.js | Only for the Vercel build script | `node -v` |
| ngrok | Public HTTPS tunnel | `ngrok -v` |

---

## 2. Install ngrok on Windows

Pick one:

```powershell
winget install --id ngrok.ngrok -e
```

```powershell
choco install ngrok
```

Or download from <https://ngrok.com/download>, unzip, and add that folder to your
`PATH` (`setx PATH "%PATH%;C:\path\to\ngrok"`), then open a **new** terminal.

Verify:

```powershell
ngrok -v
```

> Nothing in this repo hardcodes the ngrok path. The helper script searches
> `PATH` only.

---

## 3. Authenticate ngrok (your own token — never commit it)

1. Sign in at <https://dashboard.ngrok.com>.
2. Copy your token from <https://dashboard.ngrok.com/get-started/your-authtoken>.
3. Store it **once**, locally:

```powershell
ngrok config add-authtoken <YOUR_TOKEN>
```

The token is written to your user profile (`%LOCALAPPDATA%\ngrok\ngrok.yml`),
not into this repository. Do not paste it into `.env`, `vercel.json`, source
files, screenshots, or chat.

Verify a token exists without printing it:

```powershell
ngrok config check
```

---

## 4. Start MySQL (Laragon)

1. Open **Laragon** → **Start All**.
2. Confirm MySQL is running (green) and the database `ojt_db` exists.
3. Optional connectivity check:

```powershell
& 'C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe' -u root -e "USE ojt_db; SELECT COUNT(*) FROM interns;"
```

Laravel reads `DB_HOST`, `DB_PORT`, `DB_DATABASE` from `BACKEND/.env`. Keep them
at `127.0.0.1` / `3306` / `ojt_db`. **Do not** change this to a public host.

---

## 5. Start Laravel on all interfaces

Use the provided script:

```powershell
cd C:\laragon\www\OJT\BACKEND
powershell -ExecutionPolicy Bypass -File .\start-laravel-tunnel.ps1
```

It runs:

```
php artisan serve --host=0.0.0.0 --port=8000
```

`0.0.0.0` is required so ngrok (connecting over the local stack) can reach the
server. The existing `run_laravel.bat` is untouched and still binds `127.0.0.1`.

Verify locally **before** tunneling:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health | ConvertTo-Json
```

Expected: `status: "ok"`, `message: "Laravel backend is connected."`, plus
`interns_count`, `requirements_count`, `profiles_count`.

---

## 6. Start the tunnel

In a **second terminal**:

```powershell
cd C:\laragon\www\OJT\BACKEND
powershell -ExecutionPolicy Bypass -File .\start-ngrok.ps1
```

Equivalent manual command:

```powershell
ngrok http 8000
```

ngrok prints a **Forwarding** line, for example:

```
Forwarding  https://abcd-1234.ngrok-free.app -> http://localhost:8000
```

Copy only the `https://…` host. Test the tunnel:

```powershell
Invoke-RestMethod https://YOUR-NGROK-DOMAIN.ngrok-free.app/api/health -Headers @{ 'ngrok-skip-browser-warning' = 'true' } | ConvertTo-Json
```

---

## 7. Update the backend `.env` (manual — never committed)

`BACKEND/.env` is **not modified by this setup**. Edit these two lines yourself:

```env
APP_URL=https://YOUR-NGROK-DOMAIN.ngrok-free.app
APP_DEBUG=false
```

- `APP_URL` lets Laravel generate correct HTTPS links through the proxy.
- `APP_DEBUG=false` stops stack traces and env details from being served publicly.

Then restart Laravel. If you ever run `php artisan config:cache`, also run
`php artisan config:clear` after editing `.env`.

`bootstrap/app.php` already trusts ngrok's forwarded headers
(`trustProxies(at: '*')`), so `Request::isSecure()` and `url()` behave correctly
behind the HTTPS tunnel.

A ready-to-copy reference lives at `BACKEND/.env.ngrok.example`.

---

## 8. Configure the frontend API URL

### Local development

Leave it unset. `FRONTEND/js/api.js` auto-detects `http://127.0.0.1:8000/api`.
The committed `FRONTEND/js/runtime-config.js` contains an empty
`API_BASE_URL` on purpose.

### Vercel production

Vercel cannot inject `VITE_*` variables here because this project has no
bundler. Instead, `FRONTEND/scripts/vercel-build.js` runs at build time, reads
`API_BASE_URL`, and rewrites `js/runtime-config.js`.

1. Vercel -> your project -> **Settings -> General -> Root Directory**. Either
   the repo root (the root `vercel.json` runs
   `node FRONTEND/scripts/vercel-build.js`) or `FRONTEND`
   (`FRONTEND/vercel.json` runs `node scripts/vercel-build.js`) works.
2. Vercel -> **Settings -> Environment Variables** -> add:

   | Name | Value | Environments |
   |---|---|---|
   | `API_BASE_URL` | `https://YOUR-NGROK-DOMAIN.ngrok-free.app` | Production (and Preview if desired) |

   A Cloudflare quick tunnel (`https://xxxx.trycloudflare.com`) or any hosted
   Laravel URL works the same way. Use **https**; the Vercel site is https and
   browsers block `http://` backends as mixed content.

3. Redeploy. The build logs should show:

   ```
   [vercel-build] API base: https://YOUR-NGROK-DOMAIN.ngrok-free.app/api/... (from API_BASE_URL)
   ```

The `/api` suffix is added automatically if you omit it, and a trailing `/api`
on the value is stripped.

Changing the tunnel URL needs a new value + redeploy. If you only want to test a
tunnel without redeploying, open the deployed site once with:

```
https://km100portal.vercel.app/?backend=https://YOUR-TUNNEL
```

That value is stored in `localStorage` (`km100_api_base_url`) and overrides the
build-time URL from then on. Remove it with
`localStorage.removeItem('km100_api_base_url')` in DevTools -> Console, then
reload, to fall back to `runtime-config.js`.

`FRONTEND/vercel.json` and the root `vercel.json` set the build command and
disable caching of `runtime-config.js` so a redeploy takes effect immediately.

---

## 9. CORS

`BACKEND/config/cors.php` allows the production portal
(`https://km100portal.vercel.app`), every Vercel preview deployment and any
localhost port by default, and answers `OPTIONS` preflight requests.

No CORS change is needed to point the portal at a tunnel: the browser's origin
stays `https://km100portal.vercel.app`, which is already allowed. To restrict or
extend the list, add to `BACKEND/.env`:

```env
CORS_ALLOWED_ORIGINS=https://km100portal.vercel.app,https://your-app.vercel.app
```

Multiple origins are comma-separated. Restart Laravel afterwards.

`supports_credentials` stays `false` because authentication uses an
`Authorization: Bearer` header, not cookies. Do not enable it unless you also
switch to Sanctum cookie auth.

---

## 10. Testing checklist

Run these in order; stop at the first failure.

1. **Laravel local**
   ```powershell
   Invoke-RestMethod http://127.0.0.1:8000/api/health
   ```
2. **Laravel through ngrok**
   ```powershell
   Invoke-RestMethod https://YOUR-NGROK-DOMAIN.ngrok-free.app/api/health -Headers @{ 'ngrok-skip-browser-warning' = 'true' }
   ```
3. **MySQL connectivity** — the same response must include a `database` string
   that starts with `Connected to`, and non-zero `interns_count`.
4. **CORS preflight**
   ```powershell
   $h = @{ Origin = 'https://your-app.vercel.app'; 'Access-Control-Request-Method' = 'POST'; 'Access-Control-Request-Headers' = 'content-type,authorization' }
   (Invoke-WebRequest -Method Options -Uri 'https://YOUR-NGROK-DOMAIN.ngrok-free.app/api/auth/login' -Headers $h).Headers
   ```
   Expect `Access-Control-Allow-Origin` on the response.
5. **Frontend → backend from Vercel** — open the deployed site, open DevTools →
   Network, confirm requests go to `https://<ngrok-host>/api/...` and return
   `200`. The header `ngrok-skip-browser-warning` is sent automatically.
6. **Authentication** — sign in as a Super Admin; confirm a token appears in
   `localStorage.auth_token` and that `POST /api/batches` works.
7. **CRUD** — open a trainee, update a requirement status, refresh, confirm it
   persisted. Upload a document and open it from the viewer.

---

## 11. Common errors and fixes

| Symptom | Cause | Fix |
|---|---|---|
| `ERR_NGROK_3200` / ngrok page in the browser | Tunnel stopped or URL changed | Restart ngrok, update `API_BASE_URL`, redeploy |
| Response is an HTML "You are about to visit…" page | ngrok free-tier browser warning | Already handled by `ngrok-skip-browser-warning`; if calling manually, add the header |
| `CORS policy: No 'Access-Control-Allow-Origin'` | Origin not allowed or CORS not loaded | The default allowlist covers `km100portal.vercel.app`, previews and localhost; for any other origin set `CORS_ALLOWED_ORIGINS` and restart Laravel |
| `Mixed Content` / blocked `http://` request | API URL uses `http://` on an HTTPS page | Use the `https://…ngrok-free.app` URL |
| `502 Bad Gateway` from ngrok | Laravel is not running or bound to `127.0.0.1` | Use `start-laravel-tunnel.ps1` (`0.0.0.0:8000`) |
| Works locally, fails on Vercel | `API_BASE_URL` missing/wrong; no redeploy | Set the env var and redeploy; check build log line |
| `419 Page Expired` / CSRF | Calling a web (non-`/api`) route | Use `/api/...`; CSRF is already exempt for `api/*` |
| `SQLSTATE[HY000] [2002]` | MySQL stopped | Start MySQL in Laragon |
| `Unauthenticated` / `403` on writes | Missing or expired bearer token (7 days) | Sign in again |
| Scanned document 404 | Viewer points at Vercel instead of Laravel | `api.resolveDocumentUrl()` must be present; confirm the file exists under `BACKEND/public/documents/` |
| Vercel build deploys 600 MB | `documents/` not excluded | `.vercelignore` excludes `documents/`; keep it |
| `ngrok: command not found` | Not on `PATH` | Reinstall/add to `PATH`, open a new terminal |

---

## 12. Restarting the tunnel and handling URL changes

Free ngrok URLs change on every restart.

1. Stop ngrok (`Ctrl+C`) and start it again (or restart Laravel).
2. Copy the new `https://…ngrok-free.app` host.
3. Update **both**:
   - Vercel → `API_BASE_URL` = `https://<new-host>/api` → **Redeploy**.
   - `BACKEND/.env` → `APP_URL` = `https://<new-host>` → restart Laravel.
4. Hard-refresh the deployed site.

**Avoid this churn:** ngrok offers one free **static domain** per account
(Dashboard → Domains). Use it instead of the random host:

```powershell
ngrok http --domain=your-static-domain.ngrok-free.app 8000
```

---

## 13. Security precautions

- **MySQL is never tunneled.** Only port `8000` is forwarded; `3306` stays bound
  to `127.0.0.1`.
- **Set `APP_DEBUG=false`** before sharing the URL.
- **Never commit** `BACKEND/.env`, `APP_KEY`, `DB_PASSWORD`, or the ngrok
  authtoken. `.gitignore` already excludes `.env*` while keeping
  `*.example` files.
- **Keep the tunnel running only while you need it.** Anyone with the URL can
  reach the API until it stops.
- The frontend only ever receives the API base URL — never database
  credentials.
- **Pre-existing authorization gaps** (not introduced by this setup, not changed
  here): `POST /api/interns` and `PUT /api/interns/{id}` have no auth check,
  `GET /api/interns` lists all trainees publicly, and
  `RequirementController::authorizeInternAccess()` uses `$request->user()`, which
  is always `null` with the custom bearer-token setup, so its ownership check is
  bypassed. Fix these before exposing the tunnel to anyone outside your team.
- Use ngrok's **IP restrictions / basic auth** (paid features) if you must keep
  the URL open for longer.

---

## 14. Files added by this setup

| File | Purpose |
|---|---|
| `BACKEND/config/cors.php` | Explicit CORS policy + preflight caching |
| `BACKEND/bootstrap/app.php` | Trusts ngrok proxy headers (edited) |
| `BACKEND/routes/api.php` | Adds `message` to `/api/health` (edited) |
| `BACKEND/.env.ngrok.example` | Reference values to copy into `.env` |
| `BACKEND/start-laravel-tunnel.ps1` | Laravel on `0.0.0.0:8000` |
| `BACKEND/start-ngrok.ps1` | ngrok tunnel, token-aware, no hardcoded path |
| `FRONTEND/js/runtime-config.js` | Runtime API base (empty = auto-detect) |
| `FRONTEND/js/api.js` | Config-first base URL, tunnel header, doc URL resolver |
| `FRONTEND/index.html` | Loads runtime config, tunnel-safe catalog fetches |
| `FRONTEND/scripts/vercel-build.js` | Injects `API_BASE_URL` at build time |
| `FRONTEND/vercel.json` | Vercel build command + no-store for runtime config |
| `FRONTEND/.vercelignore` | Keeps the 630 MB `documents/` out of Vercel |
| `FRONTEND/.env.example` | Documents `API_BASE_URL` |

> **Status:** the local API and the configuration changes have been verified
> locally. The Vercel → ngrok leg has **not** been tested end-to-end because no
> real ngrok URL has been provided yet. Complete sections 6–8, then run
> section 10 to confirm the full path.
