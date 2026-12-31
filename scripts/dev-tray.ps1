<#
.SYNOPSIS
  Runs the VED development stack without windows, behind an icon beside the clock.

.DESCRIPTION
  start-dev.ps1 starts this script hidden. It starts MySQL (if needed), the API and the
  website, keeps their output in logs\dev, and shows a menu on the VED icon: open, restart,
  stop, logs, desktop shortcut, quit.

  It stops only servers that belong to this folder, and MySQL only if it started it.
#>
param(
  [switch]$NoBrowser,
  [switch]$SkipMySql,
  [string]$XamppDir = 'C:\xampp'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$appUrl = 'http://localhost:5173/'
$logFolder = Join-Path $root 'logs\dev'

# Sharp text and icons on scaled screens. This must run before Windows Forms loads.
Add-Type -Namespace Ved -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr handle);
'@
[void][Ved.Native]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Net.Http
[System.Windows.Forms.Application]::EnableVisualStyles()

# One icon only. A second start asks the first one to open the app.
$commands = @{}
foreach ($name in 'open', 'restart', 'stop', 'quit') {
  $commands[$name] = New-Object System.Threading.EventWaitHandle $false, 'AutoReset', "Local\VED-dev-$name"
}
$isFirst = $false
$mutex = New-Object System.Threading.Mutex $true, 'Local\VED-dev-tray', ([ref]$isFirst)
if (-not $isFirst) {
  if (-not $NoBrowser) { [void]$commands['open'].Set() }
  exit
}

$servers = @(
  [pscustomobject]@{ Name = 'API'; Port = 8000; Url = 'http://127.0.0.1:8000/health'; Log = 'api.log'; Process = $null; Probe = $null; Ready = $false; Misses = 0 }
  [pscustomobject]@{ Name = 'website'; Port = 5173; Url = 'http://127.0.0.1:5173/'; Log = 'website.log'; Process = $null; Probe = $null; Ready = $false; Misses = 0 }
)
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromSeconds(3)
$tray = @{ State = 'stopped'; Detail = ''; Deadline = $null; Database = $null; OpenWhenReady = $false; AfterStop = ''; Greeted = $false; Ticks = 0 }

# --- Processes ---------------------------------------------------------------------------

function Test-Listening([int]$Port) {
  $endpoints = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
  return [bool]($endpoints | Where-Object { $_.Port -eq $Port })
}

# The outermost process of the server on a port, or $null when another program owns the port.
function Find-OwnServer([int]$Port) {
  $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $connection) { return $null }
  $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($connection.OwningProcess)"
  $outer = $null
  $isOurs = $false
  while ($current -and "$($current.CommandLine)" -match "\b$Port\b") {
    $outer = $current
    if ("$($current.CommandLine)".IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $isOurs = $true }
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($current.ParentProcessId)"
    # Windows reuses process numbers, so a real parent must be older than its child.
    if ($parent -and $parent.CreationDate -gt $current.CreationDate) { $parent = $null }
    $current = $parent
  }
  if (-not $isOurs) { return $null }
  return Get-Process -Id $outer.ProcessId -ErrorAction SilentlyContinue
}

function Find-Node {
  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $portable = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Directory -Filter 'node-v*-win-x64' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'node.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($portable) { return $portable }
  throw 'Node.js was not found. See docs/MIGRATION_HANDOFF.md.'
}

function Start-Hidden([string]$Folder, [string]$CommandLine, [string]$LogName) {
  [void](New-Item -ItemType Directory -Force $logFolder)
  $log = Join-Path $logFolder $LogName
  # Keep the last run too: after a crash and a restart, that is the log worth reading.
  if (Test-Path $log) { Move-Item $log ($log -replace '\.log$', '.previous.log') -Force -ErrorAction SilentlyContinue }
  return Start-Process cmd.exe -ArgumentList "/d /s /c `"$CommandLine > `"$log`" 2>&1`"" -WorkingDirectory $Folder -WindowStyle Hidden -PassThru
}

function Start-Server($Server) {
  $Server.Ready = $false
  $Server.Probe = $null
  $Server.Misses = 0
  if (Test-Listening $Server.Port) {
    $Server.Process = Find-OwnServer $Server.Port
    if (-not $Server.Process) { throw "Another program is using port $($Server.Port)." }
    return
  }
  if ($Server.Port -eq 8000) {
    $env:APP_ENV = 'development'
    $env:AUTO_START_INTERPRETATION_WORKER = 'true'
    $env:PYTHONUNBUFFERED = '1'
    $python = Join-Path $root 'backend\.venv\Scripts\python.exe'
    $Server.Process = Start-Hidden (Join-Path $root 'backend') "`"$python`" -m uvicorn app.main:app --host 127.0.0.1 --port 8000" $Server.Log
  } else {
    $env:NO_COLOR = '1'
    $vite = Join-Path $root 'frontend\node_modules\vite\bin\vite.js'
    $Server.Process = Start-Hidden (Join-Path $root 'frontend') "`"$(Find-Node)`" `"$vite`" --host 127.0.0.1 --port 5173 --strictPort" $Server.Log
  }
}

function Stop-Server($Server) {
  # The process may be gone while its server still runs, so look at the port as well.
  $process = $Server.Process
  if ((-not $process -or $process.HasExited) -and (Test-Listening $Server.Port)) { $process = Find-OwnServer $Server.Port }
  if ($process -and -not $process.HasExited) {
    Start-Process taskkill.exe -ArgumentList "/PID $($process.Id) /T /F" -WindowStyle Hidden -Wait
  }
  $Server.Process = $null
  $Server.Ready = $false
  $Server.Probe = $null
}

function Start-Database {
  if ($SkipMySql -or (Test-Listening 3306)) { return }
  $mysqld = Join-Path $XamppDir 'mysql\bin\mysqld.exe'
  if (-not (Test-Path $mysqld)) { throw 'MySQL is not running and XAMPP was not found. Start MySQL yourself, then choose Restart.' }
  $settings = Join-Path $XamppDir 'mysql\bin\my.ini'
  $tray.Database = Start-Process $mysqld -ArgumentList "--defaults-file=`"$settings`"", '--standalone' -WindowStyle Hidden -PassThru
}

# Asks MySQL to close its files properly. It is never killed.
function Stop-Database {
  if (-not $tray.Database -or $tray.Database.HasExited) { $tray.Database = $null; return }
  try { [void][System.Threading.EventWaitHandle]::OpenExisting("MySQLShutdown$($tray.Database.Id)").Set() } catch { $tray.Database = $null }
}

# --- What the menu does ------------------------------------------------------------------

function Set-State([string]$State, [string]$Detail) {
  $tray.State = $State
  $tray.Detail = $Detail
  $statusItem.Text = $Detail
  $notify.Icon = $icons[$State]
  $notify.Text = $Detail
  $isIdle = $State -eq 'stopped' -or $State -eq 'problem'
  $startStopItem.Text = if ($State -eq 'stopped') { 'Start' } else { 'Stop' }
  $startStopItem.Enabled = $State -ne 'stopping'
  $restartItem.Enabled = $State -eq 'running' -or $isIdle
  $openItem.Enabled = $State -ne 'stopping'
}

function Show-Problem([string]$Message) {
  Set-State 'problem' 'VED has a problem'
  $statusItem.Text = $Message
  $notify.ShowBalloonTip(10000, 'VED has a problem', "$Message Right-click the VED icon to restart it or read the logs.", 'Warning')
}

function Start-Stack {
  Set-State 'starting' 'VED is starting...'
  $tray.Deadline = (Get-Date).AddSeconds(120)
  foreach ($server in $servers) { $server.Process = $null; $server.Ready = $false }
  Start-Database
}

function Stop-Stack([string]$Then) {
  $tray.AfterStop = $Then
  $tray.Deadline = (Get-Date).AddSeconds(30)
  Set-State 'stopping' $(if ($Then -eq 'restart') { 'VED is restarting...' } else { 'VED is stopping...' })
  foreach ($server in $servers) { Stop-Server $server }
  # A restart keeps the database running: nothing in it needs one.
  if ($Then -ne 'restart') { Stop-Database }
}

function Open-App {
  if ($tray.State -eq 'running') { Start-Process $appUrl; return }
  $tray.OpenWhenReady = $true
  if ($tray.State -eq 'stopped') { Start-Stack }
  elseif ($tray.State -eq 'problem') { Stop-Stack 'restart' }
}

function Open-Log([string]$Name) {
  $log = Join-Path $logFolder $Name
  if (Test-Path $log) { Start-Process notepad.exe -ArgumentList "`"$log`"" }
  else { [void][System.Windows.Forms.MessageBox]::Show('There is no log yet. VED did not start this server itself.', 'VED') }
}

function Add-DesktopShortcut {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) 'VED.lnk'
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  # conhost --headless starts PowerShell without a window flashing up first.
  $shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
  $shortcut.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $root 'start-dev.ps1')`" -FromShortcut"
  $shortcut.WorkingDirectory = $root
  $shortcut.IconLocation = "$(Join-Path $PSScriptRoot 'ved.ico'),0"
  $shortcut.Description = 'Start VED and open it'
  $shortcut.Save()
  $notify.ShowBalloonTip(5000, 'VED', 'The VED shortcut is on your desktop.', 'Info')
}

function Complete-Stop {
  if ($tray.AfterStop -eq 'restart') { Start-Stack; return }
  if ($tray.AfterStop -eq 'quit') {
    $notify.Visible = $false
    [System.Windows.Forms.Application]::Exit()
    return
  }
  Set-State 'stopped' 'VED is stopped'
}

# --- The clock that moves everything along (never blocks the menu) -----------------------

function Update-Starting {
  if (-not $SkipMySql -and -not (Test-Listening 3306)) {
    if ($tray.Database -and $tray.Database.HasExited) { Show-Problem 'MySQL did not start. The XAMPP Control Panel shows why.'; return }
  } else {
    foreach ($server in $servers) {
      if (-not $server.Process) { Start-Server $server; continue }
      if ($server.Ready) { continue }
      if ($server.Process.HasExited) { Show-Problem "The $($server.Name) stopped while starting."; return }
      if (-not $server.Probe) { $server.Probe = $http.GetAsync($server.Url) }
      elseif ($server.Probe.IsCompleted) {
        $server.Ready = $server.Probe.Status -eq 'RanToCompletion' -and [int]$server.Probe.Result.StatusCode -lt 500
        $server.Probe = $null
      }
    }
    if (-not ($servers | Where-Object { -not $_.Ready })) {
      Set-State 'running' 'VED is running'
      if ($tray.OpenWhenReady) { Start-Process $appUrl }
      $tray.OpenWhenReady = $false
      if (-not $tray.Greeted) { $notify.ShowBalloonTip(6000, 'VED is running', 'The VED icon is beside the clock. Right-click it for the menu.', 'Info') }
      $tray.Greeted = $true
      return
    }
  }
  if ((Get-Date) -gt $tray.Deadline) { Show-Problem 'VED did not start in 2 minutes.' }
}

function Update-Running {
  $tray.Ticks++
  if ($tray.Ticks % 6) { return } # every 3 seconds
  foreach ($server in $servers) {
    if (Test-Listening $server.Port) { $server.Misses = 0 } else { $server.Misses++ }
    if ($server.Misses -ge 2) { Show-Problem "The $($server.Name) stopped."; return }
  }
}

function Update-Stopping {
  $isBusy = [bool]($servers | Where-Object { Test-Listening $_.Port })
  if ($tray.AfterStop -ne 'restart' -and $tray.Database) {
    if ($tray.Database.HasExited) { $tray.Database = $null } else { $isBusy = $true }
  }
  if (-not $isBusy -or (Get-Date) -gt $tray.Deadline) { Complete-Stop }
}

function Invoke-Safely([scriptblock]$Action) {
  try { & $Action } catch { Show-Problem $_.Exception.Message }
}

# --- Icon and menu -----------------------------------------------------------------------

$iconSize = [System.Windows.Forms.SystemInformation]::SmallIconSize
$plainIcon = New-Object System.Drawing.Icon (Join-Path $PSScriptRoot 'ved.ico'), $iconSize

# The VED icon with a small colored dot in the corner.
function New-DottedIcon([string]$Color) {
  $bitmap = $plainIcon.ToBitmap()
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = 'AntiAlias'
  $size = [Math]::Round($bitmap.Width * 0.44)
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($Color))
  $graphics.FillEllipse($brush, $bitmap.Width - $size - 1, $bitmap.Height - $size - 1, $size, $size)
  $handle = $bitmap.GetHicon()
  $icon = [System.Drawing.Icon]::FromHandle($handle).Clone()
  [void][Ved.Native]::DestroyIcon($handle)
  $graphics.Dispose(); $brush.Dispose(); $bitmap.Dispose()
  return $icon
}

$busyIcon = New-DottedIcon '#F2C200'
$icons = @{ running = $plainIcon; starting = $busyIcon; stopping = $busyIcon; stopped = (New-DottedIcon '#9A958A'); problem = (New-DottedIcon '#E5352B') }

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.ShowImageMargin = $false

function Add-MenuItem([string]$Text, [scriptblock]$Action) {
  $item = New-Object System.Windows.Forms.ToolStripMenuItem $Text
  if ($Action) { $item.Add_Click({ Invoke-Safely $Action }.GetNewClosure()) }
  [void]$menu.Items.Add($item)
  return $item
}

$statusItem = Add-MenuItem 'VED'
$statusItem.Enabled = $false
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$openItem = Add-MenuItem 'Open VED' { Open-App }
$openItem.Font = New-Object System.Drawing.Font $openItem.Font, 'Bold'
$restartItem = Add-MenuItem 'Restart' { Stop-Stack 'restart' }
$startStopItem = Add-MenuItem 'Stop' { if ($tray.State -eq 'stopped') { Start-Stack } else { Stop-Stack '' } }
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void](Add-MenuItem 'Show the API log' { Open-Log 'api.log' })
[void](Add-MenuItem 'Show the website log' { Open-Log 'website.log' })
[void](Add-MenuItem 'Add a desktop shortcut' { Add-DesktopShortcut })
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void](Add-MenuItem 'Quit VED' { Stop-Stack 'quit' })

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.ContextMenuStrip = $menu
$notify.Add_MouseClick({ if ($_.Button -eq 'Left') { Invoke-Safely { Open-App } } })

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 500
$timer.Add_Tick({
  Invoke-Safely {
    if ($commands['quit'].WaitOne(0)) { Stop-Stack 'quit' }
    elseif ($commands['stop'].WaitOne(0)) { if ($tray.State -ne 'stopped') { Stop-Stack '' } }
    elseif ($commands['restart'].WaitOne(0)) { Stop-Stack 'restart' }
    elseif ($commands['open'].WaitOne(0)) { Open-App }
    switch ($tray.State) {
      'starting' { Update-Starting }
      'running' { Update-Running }
      'stopping' { Update-Stopping }
    }
  }
})

$tray.OpenWhenReady = -not $NoBrowser
Set-State 'stopped' 'VED is stopped'
$notify.Visible = $true
Invoke-Safely { Start-Stack }
$timer.Start()
[System.Windows.Forms.Application]::Run()

$timer.Dispose()
$notify.Dispose()
$mutex.ReleaseMutex()
