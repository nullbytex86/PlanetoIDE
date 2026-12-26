# Builds the installer and updates the locally installed PlanetoIDE, restarting it.
#
# Safe to run from a terminal or an AI agent inside PlanetoIDE: closing the app kills everything it
# started, so the install step is handed to the Windows Task Scheduler, which the app did not start.
#
#   npm run update:local                 build, then install and restart
#   npm run update:local -- -SkipBuild   install the installer that is already in dist/
#
# Log: %TEMP%\planetoide-update.log
param(
  [switch]$SkipBuild,
  [int]$DelaySeconds = 60,
  # Internal: the second half, run by the scheduled task.
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$log = Join-Path $env:TEMP 'planetoide-update.log'
$task = 'PlanetoIDE local update'
$exe = Join-Path $env:LOCALAPPDATA 'Programs\PlanetoIDE\PlanetoIDE.exe'
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$installer = Join-Path $root "dist\PlanetoIDE-Setup-$version.exe"

function Write-Log([string]$text) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $text" | Out-File $log -Append -Encoding utf8
}

function Get-InstalledApp {
  Get-Process PlanetoIDE -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
}

if ($Apply) {
  try {
    Start-Sleep -Seconds $DelaySeconds
    Write-Log "Closing PlanetoIDE"
    # A normal close, never a forced one: the app asks about unsaved files first.
    Get-InstalledApp | Where-Object { $_.MainWindowHandle -ne 0 } |
      ForEach-Object { [void]$_.CloseMainWindow() }
    $deadline = (Get-Date).AddMinutes(5)
    while (Get-InstalledApp) {
      if ((Get-Date) -gt $deadline) { throw 'PlanetoIDE is still running; nothing was installed.' }
      Start-Sleep -Seconds 1
    }
    Write-Log "Installing $installer"
    $setup = Start-Process $installer -ArgumentList '/S', '--updated' -PassThru -Wait
    if ($setup.ExitCode -ne 0) { Write-Log "Installer exit code: $($setup.ExitCode)" }
    Start-Process $exe -ArgumentList '--updated'
    Write-Log "Done: $version is running"
  } catch {
    Write-Log "FAILED: $_"
  } finally {
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  }
  return
}

if (-not $SkipBuild) {
  Push-Location $root
  try {
    & npm.cmd run package:win
    if ($LASTEXITCODE -ne 0) { throw "The build failed (exit code $LASTEXITCODE)." }
  } finally {
    Pop-Location
  }
}
if (-not (Test-Path $installer)) { throw "Installer not found: $installer" }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument (
  "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass " +
  "-File `"$PSCommandPath`" -Apply -DelaySeconds $DelaySeconds")
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $task -Action $action -Principal $principal -Settings $settings -Force |
  Out-Null
Start-ScheduledTask -TaskName $task
Write-Log "Scheduled $version in $DelaySeconds s"
Write-Output "PlanetoIDE $version will be installed and restarted in $DelaySeconds s. Log: $log"
