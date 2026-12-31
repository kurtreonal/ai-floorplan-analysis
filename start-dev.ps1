<#
.SYNOPSIS
  Start the whole VED development stack with one command, without extra windows.

.DESCRIPTION
  Starts XAMPP MySQL (if nothing listens on port 3306), the FastAPI backend (port 8000) and
  the Vite frontend (port 5173) in the background, then opens http://localhost:5173/.
  A VED icon appears beside the clock. Its menu opens, restarts, stops and quits everything
  and shows the logs (logs\dev). The work is done by scripts\dev-tray.ps1.

  A server of this folder that already runs is taken over, never started twice.

.EXAMPLE
  .\start-dev.cmd
  .\start-dev.cmd -NoBrowser
  .\start-dev.cmd -Restart
  .\start-dev.cmd -Quit
#>
param(
  [switch]$NoBrowser,
  [switch]$SkipMySql,
  [string]$XamppDir = 'C:\xampp',
  [switch]$Restart,
  [switch]$Stop,
  [switch]$Quit,
  [switch]$FromShortcut
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$frontend = Join-Path $root 'frontend'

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

function Send-ToTray([string]$Name) {
  try { [void][System.Threading.EventWaitHandle]::OpenExisting("Local\VED-dev-$Name").Set() }
  catch { throw 'VED is not running behind its icon. Start it with .\start-dev.cmd first.' }
  Write-Host "Sent to VED: $Name."
}

function Start-Tray {
  if (-not (Test-Path (Join-Path $root 'backend\.venv\Scripts\python.exe'))) { throw 'The backend venv was not found. Create it first (docs/MIGRATION_HANDOFF.md section 3.4).' }
  if (-not (Test-Path (Join-Path $root '.env'))) { throw 'The root .env file is missing. Restore it before starting (docs/MIGRATION_HANDOFF.md).' }
  if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    $npm = Find-Npm
    Write-Host 'Installing frontend packages once (npm ci)...'
    Push-Location $frontend
    try { & $npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } } finally { Pop-Location }
  }

  $arguments = "-NoProfile -STA -ExecutionPolicy Bypass -File `"$(Join-Path $root 'scripts\dev-tray.ps1')`" -XamppDir `"$XamppDir`""
  if ($NoBrowser) { $arguments += ' -NoBrowser' }
  if ($SkipMySql) { $arguments += ' -SkipMySql' }
  Start-Process powershell.exe -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden
  Write-Host 'VED is starting in the background. You can close this window.' -ForegroundColor Green
  Write-Host 'Look for the VED icon beside the clock (it may be behind the ^ arrow). Right-click it for the menu.'
}

try {
  if ($Quit) { Send-ToTray 'quit' }
  elseif ($Stop) { Send-ToTray 'stop' }
  elseif ($Restart) { Send-ToTray 'restart' }
  else { Start-Tray }
} catch {
  # The desktop shortcut has no window to print an error in.
  if ($FromShortcut) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'VED could not start')
  } else {
    Write-Host $_.Exception.Message -ForegroundColor Red
  }
  exit 1
}
