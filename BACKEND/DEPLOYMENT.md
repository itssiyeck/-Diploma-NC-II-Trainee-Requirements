# Deploying KM100 OJT Portal

Two pieces, deployed separately:

| Piece      | Host                        | What it serves                         |
|------------|-----------------------------|----------------------------------------|
| `FRONTEND` | Vercel (static)             | `index.html` + `css`, `js`, `vendor`   |
| `BACKEND`  | Railway or Render (Docker)  | Laravel `/api/*` + `public/documents`  |
| Database   | Platform MySQL              | `ojt_db` tables/rows                   |

Nothing here changes local Laragon: `http://127.0.0.1:8000` keeps working
because `FRONTEND/js/api.js` only falls back to a cloud base URL when
`API_BASE_URL` is configured.

---

## 1. Export `ojt_db` locally (safe, read-only)

`mysqldump` does not write to the source database. Use Laragon's bundled
client (Windows, Git Bash):

```bash
"C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysqldump.exe" \
  -u root -p \
  --single-transaction --quick --no-tablespaces \
  --default-character-set=utf8mb4 \
  --routines --triggers \
  ojt_db > ojt_db_$(date +%Y-%m-%d).sql
```

- `--single-transaction` gives a consistent snapshot without locking tables.
- `--no-tablespaces` avoids "Access denied; PROCESS privilege" on managed MySQL.
- The password is asked for interactively, so it never lands in shell history.

Check the dump before uploading: `head -20 ojt_db_*.sql` should show
`CREATE TABLE` statements and no `DEFINER=` clauses you do not own.

Restore into the cloud database:

```bash
# 1. create the database if the platform did not
mysql -h HOST -P PORT -u USER -p \
  -e "CREATE DATABASE IF NOT EXISTS ojt_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. import
mysql -h HOST -P PORT -u USER -p ojt_db < ojt_db_$(date +%Y-%m-%d).sql

# 3. verify
mysql -h HOST -P PORT -u USER -p -e "SHOW TABLES FROM ojt_db;"
```

Railway: copy `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`,
`MYSQLDATABASE` from the MySQL service's Connect tab. Render: use the
*External* database URL when connecting from your PC.

---

## 2. Deploy `BACKEND` on Railway

1. New Project -> Deploy from GitHub repo.
2. Service -> Settings -> **Root Directory = `BACKEND`** (so the included
   `Dockerfile` is picked up).
3. Add a MySQL database (New -> Database -> MySQL) in the same project.
4. Service -> Variables:

```env
APP_NAME="KM100 OJT Portal"
APP_ENV=production
APP_KEY=base64:...        # generate locally: php artisan key:generate --show
APP_DEBUG=false
APP_URL=https://<your-service>.up.railway.app
APP_TIMEZONE=Asia/Manila

DB_CONNECTION=mysql
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_DATABASE=${{MySQL.MYSQLDATABASE}}
DB_USERNAME=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}

SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=sync
LOG_CHANNEL=stderr

# Leave unset to use the built-in allowlist, or pin it:
# CORS_ALLOWED_ORIGINS=https://km100portal.vercel.app
```

5. Networking -> Generate Domain. Note it; the API base becomes
   `https://<your-service>.up.railway.app/api`.
6. Import the dump (step 1), then smoke test:

```bash
curl -s https://<your-service>.up.railway.app/api/health
curl -si -H "Origin: https://km100portal.vercel.app" \
     https://<your-service>.up.railway.app/api/batches | head -20
```

The second command must include
`access-control-allow-origin: https://km100portal.vercel.app`.

### Render (alternative)

1. New -> Web Service -> Docker.
2. Repository = this repo, **Root Directory = `BACKEND`**,
   Dockerfile Path = `Dockerfile`.
3. Add a Render MySQL instance and pass the same variables as above
   (`DB_HOST`/`DB_PORT`/... from the *external* or *internal* hostname).
4. Render sets `$PORT`; `docker/start.sh` binds Apache to it automatically.
   Health check path: `/api/health`.

No `Procfile` or `nixpacks.toml` is needed: the image already installs
`pdo_mysql`, enables `mod_rewrite`, points Apache at `public/`, and fixes
`storage/` permissions. A Dockerfile also takes precedence over Nixpacks on
Railway, so one file covers both hosts.

---

## 3. Deploy `FRONTEND` on Vercel

1. Project -> Settings -> **Root Directory**:
   - repo root -> Vercel reads `/vercel.json` (build `node
     FRONTEND/scripts/vercel-build.js`, output `FRONTEND/`), **or**
   - `FRONTEND` -> Vercel reads `FRONTEND/vercel.json`.
   Both are kept in sync; pick one, do not need to change anything else.
2. Settings -> Environment Variables -> Production:

```env
API_BASE_URL=https://<your-service>.up.railway.app/api
```

   The scheme must be `https://` and the value should end in `/api`
   (`scripts/vercel-build.js` adds it if missing, and rejects non-http values).
3. Redeploy. The build prints
   `[vercel-build] API_BASE_URL -> https://.../api`; check it in the build log.
4. Note: `FRONTEND/documents/` is excluded via `.vercelignore`; scans are
   served by the backend through `api.resolveDocumentUrl()`.

`vercel.json` handles the static serving rules:

- `cleanUrls` + `trailingSlash: false` -> `/index.html` resolves as `/`.
- `rewrites` sends extension-less paths to `index.html` (single page shell),
  while requests for real files (`/js/api.js`, `/css/portal.css`,
  `/vendor/...`) are served from disk. URLs containing a file extension are
  deliberately excluded from the rewrite so a typo returns a 404 instead of
  an HTML page.
- `Cache-Control: no-store` on `/js/runtime-config.js` so a newly deployed
  `API_BASE_URL` is picked up immediately.

Navigation is hash based (`#login`, `#main`), so refreshing a route never
hits the server and cannot 404.

---

## 4. Switching back to local Laragon

Nothing to change in code:

- `localhost` / `127.0.0.1` / `file://` -> `LOCAL_API_BASE_URL`
  (`http://127.0.0.1:8000/api` by default).
- Laravel serving the page itself (`<...>/public/...` or `*.test`) -> same origin.
- Vercel -> `API_BASE_URL` from the build step.

To point a deployed preview at your local backend through a tunnel, set
`API_BASE_URL` to the ngrok https URL for that environment only.

---

## 5. Known limits of the cloud setup

- `public/documents/uploads/` is container-local. On Railway/Render it is lost
  on redeploy unless you attach a volume at
  `/var/www/html/public/documents/uploads` or move uploads to object storage.
- Seeded scans that are committed to git ship with the image; the large
  ignored batch folders are not included (see `.gitignore`).
- Never commit `BACKEND/.env`, DB passwords, `APP_KEY`, or a dump of student
  records. Dumps belong in a password manager or an encrypted bucket.
