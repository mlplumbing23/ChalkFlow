<#
  Installs ChalkFlow for the current Windows user (no admin rights needed):
    - "ChalkFlow" shortcut on the Desktop and in the Start menu (opens the app window)
    - "ChalkFlow Server" in the Startup folder, so the server runs quietly after you sign in
    - starts the server now
  Run again any time (it overwrites the shortcuts). To remove everything:
    powershell -ExecutionPolicy Bypass -File tools\install-windows.ps1 -Uninstall
#>
param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$root    = Split-Path -Parent $PSScriptRoot
$vbs     = Join-Path $PSScriptRoot 'chalkflow.vbs'
$icon    = Join-Path $root 'app\icons\chalkflow.ico'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'

$targets = @{
  Desktop = Join-Path ([Environment]::GetFolderPath('Desktop'))  'ChalkFlow.lnk'
  Start   = Join-Path ([Environment]::GetFolderPath('Programs')) 'ChalkFlow.lnk'
  Startup = Join-Path ([Environment]::GetFolderPath('Startup'))  'ChalkFlow Server.lnk'
}

if ($Uninstall) {
  foreach ($p in $targets.Values) { if (Test-Path $p) { Remove-Item $p -Force; "Removed $p" } }
  try {
    Invoke-RestMethod -Uri 'http://127.0.0.1:4317/api/health' -TimeoutSec 2 | Out-Null
    "The ChalkFlow server is still running. It stops when you sign out, or end 'node.exe' in Task Manager."
  } catch {}
  "ChalkFlow shortcuts removed. Your projects in $root\data were not touched."
  return
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js is required. Install it from https://nodejs.org, then run this again.'
}

$shell = New-Object -ComObject WScript.Shell
function New-Shortcut($path, $arguments, $description) {
  $lnk = $shell.CreateShortcut($path)
  $lnk.TargetPath       = $wscript
  $lnk.Arguments        = "`"$vbs`" $arguments".Trim()
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation     = "$icon,0"
  $lnk.Description      = $description
  $lnk.Save()
  "Created $path"
}

New-Shortcut $targets.Desktop '--open' 'Open ChalkFlow'
New-Shortcut $targets.Start   '--open' 'Open ChalkFlow'
New-Shortcut $targets.Startup ''       'Starts the ChalkFlow server in the background at sign-in'

# Start the server now if it isn't already running
$running = $false
try { $running = (Invoke-RestMethod -Uri 'http://127.0.0.1:4317/api/health' -TimeoutSec 2).ok } catch {}
if (-not $running) {
  Start-Process -FilePath $wscript -ArgumentList "`"$vbs`"" -WorkingDirectory $root
  for ($i = 0; $i -lt 20 -and -not $running; $i++) {
    Start-Sleep -Milliseconds 500
    try { $running = (Invoke-RestMethod -Uri 'http://127.0.0.1:4317/api/health' -TimeoutSec 2).ok } catch {}
  }
}
if ($running) { 'ChalkFlow server is running at http://localhost:4317/app/' } else { "Server did not respond yet; see $root\data\server.log" }
