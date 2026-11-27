@echo off
title KM100 OJT Portal Server
echo ===================================================
echo Starting KM100 OJT Portal Server
echo Connected to Laragon MySQL (ojt_db)
echo Portal URL: http://127.0.0.1:8000
echo ===================================================

cd /d "%~dp0"

where php >nul 2>nul
if %errorlevel% neq 0 (
    if exist "C:\laragon\bin\php\php-8.3.37-Win32-vs16-x64\php.exe" (
        set "PATH=C:\laragon\bin\php\php-8.3.37-Win32-vs16-x64;%PATH%"
    ) else (
        echo [ERROR] PHP is not installed or not in your PATH.
        echo Please ensure Laragon is running.
        pause
        exit /b 1
    )
)

echo Starting portal server on http://127.0.0.1:8000 ...
php artisan serve --host=127.0.0.1 --port=8000
pause
