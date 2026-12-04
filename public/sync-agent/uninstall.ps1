<#
  Angadi stock sync - remove from this computer: deletes the scheduled task and %LOCALAPPDATA%\AngadiSync
  (settings, encrypted key, log). Also revoke the key in Admin -> Stock sync if the PC is being retired.
  Run:  powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AngadiSync\uninstall.ps1"
#>
[CmdletBinding()]
param([string]$Dir = (Join-Path $env:LOCALAPPDATA 'AngadiSync'))

$ErrorActionPreference = 'Stop'
if (Get-ScheduledTask -TaskName 'Angadi stock sync' -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName 'Angadi stock sync' -Confirm:$false
  Write-Host 'Scheduled task removed.'
}
if (Test-Path $Dir) {
  # This script is already in memory, so it can delete its own folder; step out of it first.
  Set-Location $env:TEMP
  Remove-Item $Dir -Recurse -Force
  Write-Host "Removed $Dir."
}
Write-Host 'Angadi stock sync is removed. Revoke its key in Admin -> Stock sync if it will not be used again.'
