# KM100 OJT Document Management Portal - Laravel Backend

This Laravel application provides direct API access to the local **MySQL** database for the KM100 Skills and Training Center Document Management & Trainee Requirements Portal.

---

## 1. Local Database Connection (Laragon + MySQL)

The `.env` file connects to your local Laragon MySQL instance:

```env
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ojt_db
DB_USERNAME=root
DB_PASSWORD=
```

Create the database in Laragon (or with the bundled MySQL client) if it does not exist yet:

```bash
mysql -u root -e "CREATE DATABASE IF NOT EXISTS ojt_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

For cloud deployment and moving `ojt_db` to a hosted MySQL database, see `BACKEND/DEPLOYMENT.md`.

---

## 2. Running Laravel

1. Open a terminal in this directory:
   ```powershell
   cd BACKEND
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
| `GET` | `/api/health` | Probes the MySQL database connection |
| `GET` | `/api/interns/search?batch={batch}&name={name}` | Searches for trainee by Batch & Name |
| `GET` | `/api/interns` | Lists all 15 trainees across 5 batches |
| `PUT` | `/api/interns/{id}` | Updates trainee credentials |
| `PUT` | `/api/requirements/{id}` | Updates requirement status / document URL |
| `POST` | `/api/auth/login` | Trainee / Admin login |
| `POST` | `/api/auth/signup` | Trainee registration |
