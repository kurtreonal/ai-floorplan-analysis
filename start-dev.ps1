<#
.SYNOPSIS
  Start the whole VED development stack with one command.

.DESCRIPTION
  1. Starts XAMPP MySQL if nothing is listening on port 3306.
  2. Opens the FastAPI backend (port 8000) in its own window.
  3. Opens the Vite frontend (port 5173) in its own window.
  4. Waits until both answer, then opens http://localhost:5173/.

  A server that is already running on its port is left alone (never started
  twice). Close a server's window to stop it. MySQL keeps running; stop it
  from the XAMPP Control Panel.

.EXAMPLE
  .\start-dev.cmd
  .\start-dev.cmd -NoBrowser
#>
param(
  [switch]$NoBrowser,
  [switch]$SkipMySql,
  [string]$XamppDir = 'C:\xampp'
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'

function Test-Listening([int]$Port) {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Until([scriptblock]$Check, [int]$Seconds, [string]$What) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Check) { Write-Host "  $What is ready." -ForegroundColor Green; return $true }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "  $What did not answer within $Seconds s. Check its window for errors." -ForegroundColor Yellow
  return $false
}

function Test-Url([string]$Url) {
  try { return (Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2).StatusCode -lt 500 } catch { return $false }
}

function Find-Npm {
  $command = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $portable = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Directory -Filter 'node-v*-win-x64' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
  if ($portable -and (Test-Path (Join-Path $portable.FullName 'npm.cmd'))) {
    $env:Path = "$($portable.FullName);$env:Path"
    return (Join-Path $portable.FullName 'npm.cmd')
  }
  throw 'npm.cmd was not found. Install Node.js or add its folder to PATH (see docs/MIGRATION_HANDOFF.md).'
}

function Start-InWindow([string]$Title, [string]$Folder, [string]$Command) {
  $script = "`$Host.UI.RawUI.WindowTitle = '$Title'; Set-Location -LiteralPath '$Folder'; $Command"
  Start-Process powershell.exe -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $script) | Out-Null
}

Write-Host 'VED development stack' -ForegroundColor Cyan

# Preconditions that would otherwise fail inside the new windows.
if (-not (Test-Path $python)) { throw "Backend venv not found at $python. Create it first (docs/MIGRATION_HANDOFF.md section 3.4)." }
if (-not (Test-Path (Join-Path $root '.env'))) { throw 'The root .env file is missing. Restore it before starting (docs/MIGRATION_HANDOFF.md).' }
$npm = Find-Npm

# 1. MySQL
if ($SkipMySql) {
  Write-Host '[1/3] MySQL: skipped (-SkipMySql).'
} elseif (Test-Listening 3306) {
  Write-Host '[1/3] MySQL is already running on port 3306.'
} else {
  $mysqld = Join-Path $XamppDir 'mysql\bin\mysqld.exe'
  $ini = Join-Path $XamppDir 'mysql\bin\my.ini'
  if (-not (Test-Path $mysqld)) { throw "MySQL is not running and $mysqld was not found. Start MySQL yourself or pass -XamppDir." }
  Write-Host '[1/3] Starting XAMPP MySQL...'
  Start-Process -FilePath $mysqld -ArgumentList @("--defaults-file=$ini", '--standalone') -WindowStyle Hidden | Out-Null
  if (-not (Wait-Until { Test-Listening 3306 } 30 'MySQL')) { throw 'MySQL did not start. Open the XAMPP Control Panel to see why.' }
}

# 2. Backend API
if (Test-Listening 8000) {
  Write-Host '[2/3] Port 8000 is already in use; assuming the API is running and leaving it alone.'
} else {
  Write-Host '[2/3] Starting the API on http://127.0.0.1:8000 ...'
  Start-InWindow 'VED API (port 8000)' $backend ("`$env:APP_ENV = 'development'; `$env:AUTO_START_INTERPRETATION_WORKER = 'true'; " +
    "& '$python' -m uvicorn app.main:app --host 127.0.0.1 --port 8000")
}

# 3. Frontend
if (Test-Listening 5173) {
  Write-Host '[3/3] Port 5173 is already in use; assuming the frontend is running and leaving it alone.'
} else {
  if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Write-Host '      Installing frontend packages once (npm ci)...'
    Push-Location $frontend
    try { & $npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } } finally { Pop-Location }
  }
  Write-Host '[3/3] Starting the frontend on http://localhost:5173 ...'
  Start-InWindow 'VED frontend (port 5173)' $frontend "& '$npm' run dev -- --host 127.0.0.1 --port 5173 --strictPort"
}

Write-Host 'Waiting for the servers...'
$apiReady = Wait-Until { Test-Url 'http://127.0.0.1:8000/health' } 90 'API'
$webReady = Wait-Until { Test-Url 'http://127.0.0.1:5173/' } 90 'Frontend'

Write-Host ''
Write-Host 'App:      http://localhost:5173/'
Write-Host 'API docs: http://localhost:8000/docs'
Write-Host 'Stop a server by closing its window. MySQL keeps running.'
if ($apiReady -and $webReady -and -not $NoBrowser) { Start-Process 'http://localhost:5173/' }
