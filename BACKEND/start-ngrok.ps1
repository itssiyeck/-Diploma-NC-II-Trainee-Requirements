<#
.SYNOPSIS
    Starts an ngrok HTTPS tunnel to the local Laravel backend.

.DESCRIPTION
    Looks for `ngrok` on PATH (no hardcoded install location), verifies that an
    authtoken is configured, then runs `ngrok http <Port>`.

    The authtoken is never read, printed, or stored by this script. Configure it
    yourself once with:
        ngrok config add-authtoken <YOUR_TOKEN>
    or set the NGROK_AUTHTOKEN environment variable for the current session.

.PARAMETER Port
    Local port to tunnel. Must match the port used by start-laravel-tunnel.ps1.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\start-ngrok.ps1
#>
[CmdletBinding()]
param(
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'

Write-Host '===================================================' -ForegroundColor Cyan
Write-Host ' KM100 OJT - ngrok tunnel' -ForegroundColor Cyan
Write-Host '===================================================' -ForegroundColor Cyan

# --- Locate ngrok (do not assume an install path) ---------------------------
$ngrok = Get-Command ngrok -ErrorAction SilentlyContinue
if (-not $ngrok) {
    Write-Host ''
    Write-Host '[ERROR] ngrok was not found on PATH.' -ForegroundColor Red
    Write-Host ''
    Write-Host 'Install it with one of these, then reopen the terminal:' -ForegroundColor Yellow
    Write-Host '  winget install --id ngrok.ngrok -e'
    Write-Host '  choco install ngrok'
    Write-Host '  or download from https://ngrok.com/download and add the folder to PATH'
    Write-Host ''
    exit 1
}

$ngrokExe = $ngrok.Source
Write-Host "ngrok  : $ngrokExe"

# --- Check authtoken WITHOUT printing it ------------------------------------
# `ngrok config check` exits 0 and reports the config file when a token exists.
$configOk = $false
try {
    $check = & $ngrokExe config check 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) { $configOk = $true }
}
catch {
    $configOk = $false
}

if (-not $configOk -and -not $env:NGROK_AUTHTOKEN) {
    Write-Host ''
    Write-Host '[WARN] No ngrok authtoken detected.' -ForegroundColor Yellow
    Write-Host '       Run once:  ngrok config add-authtoken <YOUR_TOKEN>' -ForegroundColor Yellow
    Write-Host '       Get your token from https://dashboard.ngrok.com/get-started/your-authtoken' -ForegroundColor Yellow
    Write-Host '       (Never paste the token into a file that is committed to Git.)' -ForegroundColor Yellow
    Write-Host ''
}

Write-Host "Tunnel : https://<random>.ngrok-free.app  ->  http://127.0.0.1:$Port" -ForegroundColor Green
Write-Host ''
Write-Host 'Copy the "Forwarding" HTTPS URL ngrok prints, then update:' -ForegroundColor DarkGray
Write-Host '  * Vercel env var  API_BASE_URL = https://<that-host>/api' -ForegroundColor DarkGray
Write-Host '  * BACKEND\.env    APP_URL      = https://<that-host>' -ForegroundColor DarkGray
Write-Host ''
Write-Host 'Press Ctrl+C to stop the tunnel.' -ForegroundColor DarkGray
Write-Host ''

& $ngrokExe http $Port
