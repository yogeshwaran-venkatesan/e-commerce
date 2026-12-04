<#
  Angadi stock sync - set up on the shop's billing computer (no admin rights needed).

  1. Put angadi-sync.ps1, install.ps1 and uninstall.ps1 in one folder (e.g. Downloads\angadi-sync).
  2. Open PowerShell in that folder and run:
       powershell -ExecutionPolicy Bypass -File .\install.ps1
  3. Answer the questions (the Stock sync page in the admin panel shows the address and creates the key).

  What it does: copies the script to %LOCALAPPDATA%\AngadiSync, saves your answers in config.json, saves the
  sync key ENCRYPTED for this Windows user (key.dat - useless on another PC or user), runs a test that changes
  nothing, then creates the Windows scheduled task "Angadi stock sync" (every N minutes while you are signed in).
#>
[CmdletBinding()]
param([string]$Dir = (Join-Path $env:LOCALAPPDATA 'AngadiSync'))

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $here 'angadi-sync.ps1'
if (-not (Test-Path $src)) { throw "angadi-sync.ps1 must be in the same folder as install.ps1 ($here)." }

function Ask([string]$Question, [string]$Default = '') {
  $suffix = if ($Default) { " [$Default]" } else { '' }
  $a = Read-Host "$Question$suffix"
  if ([string]::IsNullOrWhiteSpace($a)) { return $Default }
  return $a.Trim()
}

Write-Host ''
Write-Host 'Angadi stock sync - setup' -ForegroundColor Cyan
Write-Host 'Admin panel -> Stock sync shows the "Stock sync address" and lets the owner create a sync key.'
Write-Host ''

$oldConfig = $null
if (Test-Path (Join-Path $Dir 'config.json')) { try { $oldConfig = Get-Content (Join-Path $Dir 'config.json') -Raw | ConvertFrom-Json } catch { } }

do {
  $endpoint = Ask 'Stock sync address' $(if ($oldConfig) { $oldConfig.endpoint } else { '' })
  $ok = $endpoint -match '^https://[A-Za-z0-9.-]+(:\d+)?/functions/v1/stock-sync$'
  if (-not $ok) { Write-Host '  It should look like https://xxxx.supabase.co/functions/v1/stock-sync' -ForegroundColor Yellow }
} until ($ok)

do {
  $secure = Read-Host 'Sync key (angsync_...; typing is hidden)' -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  $ok = $plain.Trim() -match '^angsync_[A-Za-z0-9_-]{43}$'
  if (-not $ok) { Write-Host '  That does not look like a sync key (angsync_ + 43 characters).' -ForegroundColor Yellow }
} until ($ok)
$secure = ConvertTo-SecureString $plain.Trim() -AsPlainText -Force
$plain = $null

$mode = ''
while ($mode -ne 'folder' -and $mode -ne 'tally') {
  $mode = (Ask 'Where does stock come from? folder = an export folder (any software), tally = Tally on this PC' $(if ($oldConfig) { $oldConfig.mode } else { 'folder' })).ToLowerInvariant()
}

$config = [ordered]@{
  endpoint = $endpoint
  mode = $mode
  folder = ''
  filePattern = '*.xlsx;*.csv'
  columns = [ordered]@{ code = ''; quantity = ''; unit = '' }
  looseUnit = 'kg'
  tally = [ordered]@{ url = 'http://localhost:9000'; company = ''; codeField = 'name' }
  intervalMinutes = 10
}

if ($mode -eq 'folder') {
  do {
    $config.folder = Ask 'Folder where the billing software saves the stock report' $(if ($oldConfig) { $oldConfig.folder } else { 'C:\AngadiExports' })
    if (-not (Test-Path $config.folder)) {
      if ((Ask "Folder does not exist. Create it? (y/n)" 'y') -eq 'y') { New-Item -ItemType Directory -Path $config.folder | Out-Null }
    }
  } until (Test-Path $config.folder)
  Write-Host '  Column names: press Enter to let the script guess from the headers (Item Code / Closing Stock / Unit ...).'
  $config.columns.code = Ask '  Item code column name (optional)'
  $config.columns.quantity = Ask '  Quantity column name (optional)'
  $config.columns.unit = Ask '  Unit column name (optional)'
} else {
  Write-Host '  In Tally: F1 Help -> Settings -> Connectivity -> "Client/Server configuration": TallyPrime acts as Both / Server, port 9000.'
  $config.tally.url = Ask '  Tally address' 'http://localhost:9000'
  $config.tally.company = Ask '  Company name in Tally (Enter = the company that is open)'
  $cf = ''
  while ($cf -ne 'name' -and $cf -ne 'partno') { $cf = (Ask '  Match products by Tally item name or part number? (name/partno)' 'name').ToLowerInvariant() }
  $config.tally.codeField = $cf
  Write-Host '  In the admin panel, put the same Tally item name (or part no.) in each product''s "Billing code".'
}
$lu = ''
while ($lu -ne 'kg' -and $lu -ne 'g') { $lu = (Ask 'Loose items without a unit are in kg/litres or g/ml? (kg/g)' 'kg').ToLowerInvariant() }
$config.looseUnit = $lu
$iv = 0
while ($iv -lt 5 -or $iv -gt 120) { [void][int]::TryParse((Ask 'Send every how many minutes (5-120)' '10'), [ref]$iv) }
$config.intervalMinutes = $iv

# Save.
if (-not (Test-Path $Dir)) { New-Item -ItemType Directory -Path $Dir | Out-Null }
Copy-Item -Path $src -Destination (Join-Path $Dir 'angadi-sync.ps1') -Force
Copy-Item -Path (Join-Path $here 'uninstall.ps1') -Destination (Join-Path $Dir 'uninstall.ps1') -Force -ErrorAction SilentlyContinue
Get-ChildItem $Dir -Filter *.ps1 | Unblock-File -ErrorAction SilentlyContinue
$config | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $Dir 'config.json') -Encoding UTF8
($secure | ConvertFrom-SecureString) | Set-Content -Path (Join-Path $Dir 'key.dat') -Encoding ASCII
Remove-Item (Join-Path $Dir 'state.json') -ErrorAction SilentlyContinue
Write-Host "Saved to $Dir" -ForegroundColor Green

# Test (changes nothing).
Write-Host ''
Write-Host 'Testing (nothing is changed)...' -ForegroundColor Cyan
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Dir 'angadi-sync.ps1') -Dir $Dir -DryRun
if ($LASTEXITCODE -ne 0) {
  Write-Host 'The test failed - see the message above and sync.log. Fix it and run install.ps1 again.' -ForegroundColor Red
  exit 1
}

# Schedule.
$taskName = 'Angadi stock sync'
$arg = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$(Join-Path $Dir 'angadi-sync.ps1')`" -Dir `"$Dir`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg -WorkingDirectory $Dir
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $config.intervalMinutes) -RepetitionDuration (New-TimeSpan -Days 3650)
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($repeat, $logon) -Settings $settings -Principal $principal `
  -Description 'Sends stock from the billing software to the Angadi online shop.' -Force | Out-Null

Write-Host ''
Write-Host "Done. Stock is sent every $($config.intervalMinutes) minutes while this Windows user is signed in." -ForegroundColor Green
Write-Host "Log: $(Join-Path $Dir 'sync.log')"
Write-Host "Remove: powershell -ExecutionPolicy Bypass -File `"$(Join-Path $Dir 'uninstall.ps1')`""
