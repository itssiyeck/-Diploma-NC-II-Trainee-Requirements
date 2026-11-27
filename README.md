# KM100 OJT Document Management Portal - Laravel Backend

This Laravel application provides direct API access to the **Supabase PostgreSQL** database for the KM100 Skills and Training Center Document Management & Trainee Requirements Portal.

---

## 1. Direct Supabase Database Connection

The `.env` file is pre-configured to connect to your Supabase PostgreSQL instance:

```env
DB_CONNECTION=pgsql
DB_HOST=db.huhdxgzwtazqxjirwgby.supabase.co
DB_PORT=5432
DB_DATABASE=postgres
DB_USERNAME=postgres
DB_PASSWORD=your-supabase-db-password
DB_SSLMODE=require
```

### Where to get your database password:
1. Open your Supabase Dashboard: **https://supabase.com/dashboard/project/huhdxgzwtazqxjirwgby/settings/database**
2. Under **Database Password**, enter the password you set when you created your Supabase project (or click **Reset database password** if you forgot it).
3. Put that password in `backend-laravel/.env` at `DB_PASSWORD`.

---

## 2. Running Laravel

1. Open a terminal in this directory:
   ```powershell
   cd backend-laravel
   ```
2. Install dependencies (first time only):
   ```powershell
   composer install
   ```
3. Generate application key:
   ```powershell
   php artisan key:generate
   ```
4. Start the server:
   ```powershell
   php artisan serve --port=8000
   ```
   *(Or double-click `run_laravel.bat`)*

---

## 3. API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Probes Supabase database connection |
| `GET` | `/api/interns/search?batch={batch}&name={name}` | Searches for trainee by Batch & Name |
| `GET` | `/api/interns` | Lists all 15 trainees across 5 batches |
| `PUT` | `/api/interns/{id}` | Updates trainee credentials |
| `PUT` | `/api/requirements/{id}` | Updates requirement status / document URL |
| `POST` | `/api/auth/login` | Trainee / Admin login |
| `POST` | `/api/auth/signup` | Trainee registration |
