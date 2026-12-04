<#
  Tests for public/sync-agent/angadi-sync.ps1 (Windows PowerShell 5.1). Run from the repo root:
    powershell -ExecutionPolicy Bypass -File tools\sync-agent-tests\test-sync-agent.ps1
  Needs Python (for the .xlsx fixture and a mock stock-sync server on 127.0.0.1:4721).
#>
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$agent = Join-Path $root 'public\sync-agent\angadi-sync.ps1'
$fail = 0
$pass = 0
function Check([string]$Name, [bool]$Ok, $Detail = '') {
  if ($Ok) { $script:pass++; Write-Host "  ok   $Name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "  FAIL $Name  $Detail" -ForegroundColor Red }
}

$env:ANGADI_SYNC_NO_MAIN = '1'
. $agent
$env:ANGADI_SYNC_NO_MAIN = ''

Write-Host 'quantities and units'
$q = ConvertFrom-Quantity '1,250.500'; Check 'thousands' ($q.Quantity -eq 1250.5 -and -not $q.Unit)
$q = ConvertFrom-Quantity '12.5 kg'; Check 'suffix unit' ($q.Quantity -eq 12.5 -and $q.Unit -eq 'kg')
$q = ConvertFrom-Quantity '(3)'; Check 'brackets negative' ($q.Quantity -eq -3)
$q = ConvertFrom-Quantity '-3 Nos'; Check 'negative + Nos' ($q.Quantity -eq -3 -and $q.Unit -eq 'pcs')
Check 'garbage' ($null -eq (ConvertFrom-Quantity 'abc'))
Check 'unknown unit' ($null -eq (ConvertFrom-Quantity '5 boxes'))
Check 'empty' ($null -eq (ConvertFrom-Quantity '  '))
Check 'huge' ($null -eq (ConvertFrom-Quantity '1000000000'))
Check 'Ltr' ((ConvertTo-SyncUnit 'Ltr') -eq 'l')

$tmp = Join-Path $env:TEMP ('angadi-sync-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  Write-Host 'CSV'
  $csv = Join-Path $tmp 'stock.csv'
  $text = "Stock report;;`r`nItem Code;Item Name;Closing Stock;Unit`r`nTD01;""Toor dal; loose"";""12,5"";kg`r`nSOAP 75G;""Neem """"soap"""""";40;Nos`r`nBAD;x;lots;`r`n;blank code;5;`r`n"
  [IO.File]::WriteAllText($csv, $text, (New-Object Text.UTF8Encoding($true)))
  $rows = Read-CsvRows $csv
  Check 'semicolon + quotes' ($rows[2][1] -eq 'Toor dal; loose' -and $rows[3][1] -eq 'Neem "soap"') ($rows[2] -join '|')
  $r = ConvertTo-SyncItems $rows ([pscustomobject]@{ code = ''; quantity = ''; unit = '' })
  # "12,5" in a semicolon file is read as 125 (commas are thousands separators) - documented behaviour.
  Check 'csv items' ($r.Items.Count -eq 2 -and $r.Items[0].code -eq 'TD01' -and $r.Items[0].unit -eq 'kg' -and $r.Items[1].unit -eq 'pcs') ($r.Items | ConvertTo-Json -Compress)
  Check 'csv skipped' ($r.Skipped -eq 1)
  $threw = $false; try { ConvertTo-SyncItems $rows ([pscustomobject]@{ code = 'Nope'; quantity = ''; unit = '' }) | Out-Null } catch { $threw = $_.Exception.Message -like '*code column*' }
  Check 'named column missing' $threw

  Write-Host 'XLSX'
  $xlsx = Join-Path $tmp 'stock.xlsx'
  & python (Join-Path $PSScriptRoot 'make_xlsx.py') $xlsx
  $rows = Read-XlsxRows $xlsx
  Check 'rels target + gaps' ($rows[1][0] -eq 'Item Code' -and $rows[1][2] -eq 'Closing Stock' -and $rows[1][1] -eq '') ($rows[1] -join '|')
  $r = ConvertTo-SyncItems $rows ([pscustomobject]@{ code = ''; quantity = ''; unit = '' })
  Check 'xlsx items' ($r.Items.Count -eq 3 -and $r.Items[0].quantity -eq 12.5 -and $r.Items[0].unit -eq 'kg' -and $r.Items[2].code -eq 'NEW-1' -and $r.Items[2].quantity -eq -2) ($r.Items | ConvertTo-Json -Compress)

  Write-Host 'Tally'
  $xml = @'
<ENVELOPE><COLLECTION>
<STOCKITEM NAME="Toor Dal Loose"><PARTNO>TD01</PARTNO><CLOSINGBALANCE> 12.500 kgs</CLOSINGBALANCE><BASEUNITS>kgs</BASEUNITS></STOCKITEM>
<STOCKITEM NAME="Neem Soap &amp; Co"><PARTNO></PARTNO><CLOSINGBALANCE>-3 Nos</CLOSINGBALANCE></STOCKITEM>
<STOCKITEM NAME="Rice 1kg Bag&#4;"><CLOSINGBALANCE>1,200 Pcs = 100 Box</CLOSINGBALANCE></STOCKITEM>
<STOCKITEM NAME="Empty"><CLOSINGBALANCE></CLOSINGBALANCE></STOCKITEM>
</COLLECTION></ENVELOPE>
'@
  $t = ConvertFrom-TallyXml $xml 'name'
  Check 'tally names' ($t.Items.Count -eq 4 -and $t.Items[0].code -eq 'Toor Dal Loose' -and $t.Items[0].quantity -eq 12.5 -and $t.Items[0].unit -eq 'kg') ($t.Items | ConvertTo-Json -Compress)
  Check 'tally entity + negative' ($t.Items[1].code -eq 'Neem Soap & Co' -and $t.Items[1].quantity -eq -3 -and $t.Items[1].unit -eq 'pcs')
  Check 'tally compound unit + control char' ($t.Items[2].quantity -eq 1200 -and $t.Items[2].code -eq 'Rice 1kg Bag') ($t.Items[2] | ConvertTo-Json -Compress)
  Check 'tally empty balance = 0' ($t.Items[3].quantity -eq 0)
  $t = ConvertFrom-TallyXml $xml 'partno'
  Check 'tally part numbers' ($t.Items.Count -eq 1 -and $t.Items[0].code -eq 'TD01')
  Check 'tally request escapes company' ((Get-TallyRequest 'A&B') -like '*<SVCURRENTCOMPANY>A&amp;B</SVCURRENTCOMPANY>*')

  Write-Host 'endpoint rule'
  Check 'https supabase ok' (Test-Endpoint 'https://abc.supabase.co/functions/v1/stock-sync')
  Check 'http remote refused' (-not (Test-Endpoint 'http://abc.supabase.co/functions/v1/stock-sync'))
  Check 'other path refused' (-not (Test-Endpoint 'https://evil.example/collect'))

  Write-Host 'end to end (mock server)'
  $dir = Join-Path $tmp 'agent'
  $exports = Join-Path $tmp 'exports'
  New-Item -ItemType Directory -Path $dir, $exports | Out-Null
  Copy-Item $xlsx (Join-Path $exports 'today.xlsx')
  $captured = Join-Path $tmp 'requests.jsonl'
  $server = Start-Process python -ArgumentList @(('"' + (Join-Path $PSScriptRoot 'mock_server.py') + '"'), '4721', ('"' + $captured + '"')) -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 2
  try {
    @{ endpoint = 'http://127.0.0.1:4721/functions/v1/stock-sync'; mode = 'folder'; folder = $exports; filePattern = '*.xlsx;*.csv'; looseUnit = 'kg'
       columns = @{ code = ''; quantity = ''; unit = '' } } | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $dir 'config.json') -Encoding UTF8
    $key = 'angsync_' + ('A' * 43)
    (ConvertTo-SecureString $key -AsPlainText -Force | ConvertFrom-SecureString) | Set-Content (Join-Path $dir 'key.dat')

    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir
    Check 'run 1 exit 0' ($LASTEXITCODE -eq 0)
    $reqs = @(Get-Content $captured | ForEach-Object { $_ | ConvertFrom-Json })
    Check 'one request with key + items + countedAt' ($reqs.Count -eq 1 -and $reqs[0].key -eq $key -and $reqs[0].body.items.Count -eq 3 -and $reqs[0].body.countedAt -and $reqs[0].body.dryRun -eq $false -and $reqs[0].body.looseUnit -eq 'kg')
    Check 'log written' ((Get-Content (Join-Path $dir 'sync.log') -Raw) -like '*matched 2, changed 1, problems 1*')

    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir
    Check 'unchanged file not re-sent' (@(Get-Content $captured).Count -eq 1)
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir -DryRun
    $last = (Get-Content $captured | Select-Object -Last 1) | ConvertFrom-Json
    Check 'dry run sends dryRun=true' ($last.body.dryRun -eq $true)

    $bad = 'angsync_REVOKED' + ('x' * 36)
    (ConvertTo-SecureString $bad -AsPlainText -Force | ConvertFrom-SecureString) | Set-Content (Join-Path $dir 'key.dat')
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir -Force
    Check 'revoked key -> exit 1 + clear log' ($LASTEXITCODE -eq 1 -and (Get-Content (Join-Path $dir 'sync.log') -Raw) -like '*sync key was refused*')

    Write-Host 'end to end (Tally mode)'
    (ConvertTo-SecureString $key -AsPlainText -Force | ConvertFrom-SecureString) | Set-Content (Join-Path $dir 'key.dat')
    $tallyCfg = @{ endpoint = 'http://127.0.0.1:4721/functions/v1/stock-sync'; mode = 'tally'; looseUnit = 'kg'
       tally = @{ url = 'http://127.0.0.1:4721'; company = ''; codeField = 'name' } }
    $tallyCfg | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $dir 'config.json') -Encoding UTF8
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir -Force
    $last = (Get-Content $captured | Select-Object -Last 1) | ConvertFrom-Json
    Check 'tally run sends Tally stock' ($LASTEXITCODE -eq 0 -and $last.body.items.Count -eq 2 -and $last.body.items[0].code -eq 'Toor Dal Loose' -and $last.body.items[0].unit -eq 'kg' -and $last.body.countedAt) ($last.body | ConvertTo-Json -Compress -Depth 4)
    $tallyCfg.tally.url = 'http://127.0.0.1:4722'
    $tallyCfg | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $dir 'config.json') -Encoding UTF8
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agent -Dir $dir -Force
    Check 'tally closed -> exit 1 + clear log' ($LASTEXITCODE -eq 1 -and (Get-Content (Join-Path $dir 'sync.log') -Raw) -like '*Could not reach Tally*')
  } finally {
    Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  }
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
