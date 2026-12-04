<#
  Angadi stock sync agent  (Windows PowerShell 5.1+, no install, no admin rights)

  Sends the shop's stock from its billing software to the online shop, every few minutes, via
  the stock-sync API (docs/STOCK_SYNC_API.md). Two modes:
    folder  the newest stock export (.xlsx / .csv) in a folder - works with ANY billing software
    tally   asks Tally (Prime / ERP 9, "Enable ODBC / HTTP server" on port 9000) for every stock
            item's closing balance

  Files (all in %LOCALAPPDATA%\AngadiSync, created by install.ps1):
    angadi-sync.ps1           this script
    config.json               settings (no secrets)
    key.dat                   the shop's sync key, encrypted for this Windows user (DPAPI)
    state.json                what was sent last (to skip unchanged data)
    sync.log                  what happened (newest at the bottom; trimmed at 1 MB)

  Run once by hand:  powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AngadiSync\angadi-sync.ps1"
  Test without changing stock:  add  -DryRun
#>
[CmdletBinding()]
param(
  [string]$Dir = (Join-Path $env:LOCALAPPDATA 'AngadiSync'),
  [switch]$DryRun,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$AgentVersion = '1.0.0'
$MaxItemsPerCall = 5000

# -- logging ---------------------------------------------------------------------
function Write-Log([string]$Message, [string]$Level = 'INFO') {
  $line = '{0} [{1}] {2}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Level, $Message
  if ($script:LogPath) {
    try {
      if ((Test-Path $script:LogPath) -and (Get-Item $script:LogPath).Length -gt 1MB) {
        $keep = Get-Content $script:LogPath -Tail 2000
        Set-Content -Path $script:LogPath -Value $keep -Encoding UTF8
      }
      Add-Content -Path $script:LogPath -Value $line -Encoding UTF8
    } catch { }
  }
  Write-Host $line
}

# -- quantities, units, columns (same rules as the admin upload page) ---------------
$UnitMap = @{
  'kg' = 'kg'; 'kgs' = 'kg'; 'kilo' = 'kg'; 'kilogram' = 'kg'; 'kilograms' = 'kg'
  'g' = 'g'; 'gm' = 'g'; 'gms' = 'g'; 'gram' = 'g'; 'grams' = 'g'; 'grm' = 'g'
  'l' = 'l'; 'ltr' = 'l'; 'ltrs' = 'l'; 'lt' = 'l'; 'litre' = 'l'; 'litres' = 'l'; 'liter' = 'l'; 'liters' = 'l'
  'ml' = 'ml'; 'mls' = 'ml'
  'pcs' = 'pcs'; 'pc' = 'pcs'; 'nos' = 'pcs'; 'no' = 'pcs'; 'no.' = 'pcs'; 'nos.' = 'pcs'; 'unit' = 'pcs'; 'units' = 'pcs'; 'each' = 'pcs'; 'pkt' = 'pcs'; 'pkts' = 'pcs'
}

function ConvertTo-SyncUnit([string]$Text) {
  if (-not $Text) { return $null }
  $k = $Text.Trim().ToLowerInvariant()
  if ($UnitMap.ContainsKey($k)) { return $UnitMap[$k] }
  return $null
}

<# "1,250.500" -> 1250.5; "12.5 kg" -> 12.5 + kg; "(3)" / "-3" -> -3; "" -> $null #>
function ConvertFrom-Quantity([string]$Text) {
  if ($null -eq $Text) { return $null }
  $t = $Text.Trim()
  if (-not $t) { return $null }
  $neg = $false
  if ($t -match '^\((.*)\)$') { $neg = $true; $t = $Matches[1].Trim() }
  $m = [regex]::Match($t, '^(-?)\s*([0-9][0-9,]*(?:\.[0-9]+)?|\.[0-9]+)\s*([A-Za-z.]*)$')
  if (-not $m.Success) { return $null }
  if ($m.Groups[1].Value -eq '-') { $neg = -not $neg }
  $num = [double]::Parse(($m.Groups[2].Value -replace ',', ''), [Globalization.CultureInfo]::InvariantCulture)
  if ($neg) { $num = -$num }
  if ([math]::Abs($num) -ge 1e9) { return $null }
  $unit = $null
  if ($m.Groups[3].Value) {
    $unit = ConvertTo-SyncUnit $m.Groups[3].Value
    if (-not $unit) { return $null }
  }
  return [pscustomobject]@{ Quantity = $num; Unit = $unit }
}

$CodeHeader = '^(item ?code|code|sku|barcode|item ?no\.?|product ?code|part ?no\.?|alias)$'
$QtyHeader = '(closing|stock|qty|quantity|balance|in ?hand)'
$UnitHeader = '^(unit|units|uom)$'

<# First row (of the first 20) with at least two non-empty cells. #>
function Find-HeaderRow($Rows) {
  $limit = [math]::Min(20, $Rows.Count)
  for ($i = 0; $i -lt $limit; $i++) {
    $filled = @($Rows[$i] | Where-Object { $_ -and "$_".Trim() }).Count
    if ($filled -ge 2) { return $i }
  }
  return -1
}

function Find-Column($Header, [string]$Wanted, [string]$Pattern) {
  for ($i = 0; $i -lt $Header.Count; $i++) {
    $h = "$($Header[$i])".Trim()
    if ($Wanted) { if ($h -ieq $Wanted.Trim()) { return $i } }
    elseif ($h -and ($h.ToLowerInvariant() -match $Pattern)) { return $i }
  }
  return -1
}

<# Rows (arrays of strings) -> @{ Items; Skipped }. #>
function ConvertTo-SyncItems($Rows, $Columns) {
  $hi = Find-HeaderRow $Rows
  if ($hi -lt 0) { throw 'No header row found in the file.' }
  $header = $Rows[$hi]
  $ci = Find-Column $header $Columns.code $CodeHeader
  $qi = Find-Column $header $Columns.quantity $QtyHeader
  $ui = -1
  if ($Columns.unit) { $ui = Find-Column $header $Columns.unit $UnitHeader } else { $ui = Find-Column $header '' $UnitHeader }
  if ($ci -lt 0) { throw ('Item code column not found. Headers: ' + (($header | Where-Object { $_ }) -join ' | ')) }
  if ($qi -lt 0) { throw ('Quantity column not found. Headers: ' + (($header | Where-Object { $_ }) -join ' | ')) }
  $items = New-Object System.Collections.ArrayList
  $skipped = 0
  for ($r = $hi + 1; $r -lt $Rows.Count; $r++) {
    $row = $Rows[$r]
    $code = if ($ci -lt $row.Count) { "$($row[$ci])".Trim() } else { '' }
    if (-not $code) { continue }
    if ($code.Length -gt 64 -or $code -match '[\x00-\x1f\x7f]') { $skipped++; continue }
    $q = ConvertFrom-Quantity $(if ($qi -lt $row.Count) { "$($row[$qi])" } else { '' })
    if (-not $q) { $skipped++; continue }
    $unit = $q.Unit
    if (-not $unit -and $ui -ge 0 -and $ui -lt $row.Count -and "$($row[$ui])".Trim()) {
      $unit = ConvertTo-SyncUnit "$($row[$ui])"
      if (-not $unit) { $skipped++; continue }
    }
    $item = [ordered]@{ code = $code; quantity = $q.Quantity }
    if ($unit) { $item.unit = $unit }
    [void]$items.Add($item)
  }
  return @{ Items = $items; Skipped = $skipped }
}

# -- reading files --------------------------------------------------------------
function Read-CsvRows([string]$Path) {
  $bytes = [IO.File]::ReadAllBytes($Path)
  $text = $null
  if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { $text = [Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2) }
  elseif ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $text = [Text.Encoding]::UTF8.GetString($bytes, 3, $bytes.Length - 3) }
  else {
    try { $text = (New-Object Text.UTF8Encoding($false, $true)).GetString($bytes) }
    catch { $text = [Text.Encoding]::GetEncoding(1252).GetString($bytes) }
  }
  $first = ($text -split "`n", 2)[0]
  $delim = ','
  $counts = @{ ',' = ($first.Split(',').Count); ';' = ($first.Split(';').Count); "`t" = ($first.Split("`t").Count) }
  foreach ($d in @(';', "`t")) { if ($counts[$d] -gt $counts[$delim]) { $delim = $d } }
  # RFC 4180 parser (quotes, doubled quotes, newlines inside quotes).
  $rows = New-Object System.Collections.ArrayList
  $row = New-Object System.Collections.ArrayList
  $field = New-Object Text.StringBuilder
  $inQ = $false
  for ($i = 0; $i -lt $text.Length; $i++) {
    $c = $text[$i]
    if ($inQ) {
      if ($c -eq '"') {
        if ($i + 1 -lt $text.Length -and $text[$i + 1] -eq '"') { [void]$field.Append('"'); $i++ } else { $inQ = $false }
      } else { [void]$field.Append($c) }
    } elseif ($c -eq '"') { $inQ = $true }
    elseif ("$c" -eq $delim) { [void]$row.Add($field.ToString()); [void]$field.Clear() }
    elseif ($c -eq "`n") {
      [void]$row.Add($field.ToString().TrimEnd("`r")); [void]$field.Clear()
      [void]$rows.Add(@($row)); $row = New-Object System.Collections.ArrayList
    } else { [void]$field.Append($c) }
  }
  if ($field.Length -gt 0 -or $row.Count -gt 0) { [void]$row.Add($field.ToString().TrimEnd("`r")); [void]$rows.Add(@($row)) }
  return , $rows
}

function Read-ZipText($Zip, [string]$Name) {
  $e = $Zip.GetEntry($Name)
  if (-not $e) { return $null }
  if ($e.Length -gt 60MB) { throw "File part $Name is too large." }
  $sr = New-Object IO.StreamReader($e.Open(), [Text.Encoding]::UTF8)
  try { return $sr.ReadToEnd() } finally { $sr.Dispose() }
}

function Get-ColumnIndex([string]$Ref) {
  $letters = ($Ref -replace '[0-9]', '').ToUpperInvariant()
  $n = 0
  foreach ($ch in $letters.ToCharArray()) { $n = $n * 26 + ([int][char]$ch - 64) }
  return $n - 1
}

<# First worksheet of an .xlsx as rows of strings (shared + inline strings, numbers, booleans). #>
function Read-XlsxRows([string]$Path) {
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($Path)
  try {
    $wb = [xml](Read-ZipText $zip 'xl/workbook.xml')
    $sheet = $wb.SelectSingleNode("//*[local-name()='sheet']")
    if (-not $sheet) { throw 'The workbook has no sheets.' }
    $rid = $sheet.GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
    $target = 'worksheets/sheet1.xml'
    $relsText = Read-ZipText $zip 'xl/_rels/workbook.xml.rels'
    if ($relsText -and $rid) {
      $rel = ([xml]$relsText).SelectSingleNode("//*[local-name()='Relationship'][@Id='$rid']")
      if ($rel) { $target = $rel.GetAttribute('Target') }
    }
    $sheetPath = if ($target.StartsWith('/')) { $target.TrimStart('/') } else { 'xl/' + $target }
    $strings = New-Object System.Collections.ArrayList
    $sst = Read-ZipText $zip 'xl/sharedStrings.xml'
    if ($sst) {
      foreach ($si in ([xml]$sst).SelectNodes("//*[local-name()='si']")) {
        $parts = foreach ($t in $si.SelectNodes(".//*[local-name()='t']")) { $t.InnerText }
        [void]$strings.Add(($parts -join ''))
      }
    }
    $sheetXml = Read-ZipText $zip $sheetPath
    if (-not $sheetXml) { throw "Worksheet $sheetPath not found." }
    $rows = New-Object System.Collections.ArrayList
    foreach ($r in ([xml]$sheetXml).SelectNodes("//*[local-name()='sheetData']/*[local-name()='row']")) {
      $cells = @{}
      $max = -1
      $auto = 0
      foreach ($c in $r.SelectNodes("*[local-name()='c']")) {
        $ref = $c.GetAttribute('r')
        $idx = if ($ref) { Get-ColumnIndex $ref } else { $auto }
        $auto = $idx + 1
        $type = $c.GetAttribute('t')
        $v = $c.SelectSingleNode("*[local-name()='v']")
        $val = ''
        if ($type -eq 's' -and $v) { $i = [int]$v.InnerText; if ($i -lt $strings.Count) { $val = $strings[$i] } }
        elseif ($type -eq 'inlineStr') { $val = (($c.SelectNodes(".//*[local-name()='t']") | ForEach-Object { $_.InnerText }) -join '') }
        elseif ($type -eq 'b' -and $v) { $val = if ($v.InnerText -eq '1') { 'TRUE' } else { 'FALSE' } }
        elseif ($type -eq 'e') { $val = '' }
        elseif ($v) { $val = $v.InnerText }
        $cells[$idx] = $val
        if ($idx -gt $max) { $max = $idx }
      }
      $arr = @(for ($k = 0; $k -le $max; $k++) { if ($cells.ContainsKey($k)) { $cells[$k] } else { '' } })
      [void]$rows.Add($arr)
    }
    return , $rows
  } finally { $zip.Dispose() }
}

function Read-ExportRows([string]$Path) {
  switch -regex ([IO.Path]::GetExtension($Path).ToLowerInvariant()) {
    '^\.xlsx$' { return , (Read-XlsxRows $Path) }
    '^\.(csv|txt)$' { return , (Read-CsvRows $Path) }
    '^\.xls$' { throw 'Old .xls files cannot be read. Export as .xlsx or .csv instead.' }
    default { throw "Unsupported file type: $Path" }
  }
}

# -- Tally ----------------------------------------------------------------------
function Get-TallyRequest([string]$Company) {
  $static = '<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>'
  if ($Company) { $static += '<SVCURRENTCOMPANY>' + [Security.SecurityElement]::Escape($Company) + '</SVCURRENTCOMPANY>' }
  return @"
<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>AngadiStockItems</ID></HEADER>
<BODY><DESC><STATICVARIABLES>$static</STATICVARIABLES>
<TDL><TDLMESSAGE><COLLECTION NAME="AngadiStockItems" ISMODIFY="No"><TYPE>StockItem</TYPE>
<NATIVEMETHOD>Name</NATIVEMETHOD><NATIVEMETHOD>PartNo</NATIVEMETHOD><NATIVEMETHOD>ClosingBalance</NATIVEMETHOD><NATIVEMETHOD>BaseUnits</NATIVEMETHOD>
</COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>
"@
}

<# Tally's reply -> items. Code = item name (default) or part number. Balance like " 12.500 kgs" or "-3 Nos". #>
function ConvertFrom-TallyXml([string]$Xml, [string]$CodeField = 'name') {
  $clean = [regex]::Replace($Xml, '&#([0-9]+);', { param($m) $n = [int]$m.Groups[1].Value; if ($n -lt 32 -and $n -ne 9 -and $n -ne 10 -and $n -ne 13) { '' } else { $m.Value } })
  $doc = [xml]$clean
  $items = New-Object System.Collections.ArrayList
  $skipped = 0
  foreach ($si in $doc.SelectNodes("//*[local-name()='STOCKITEM']")) {
    $name = $si.GetAttribute('NAME')
    if (-not $name) { $n = $si.SelectSingleNode("*[local-name()='NAME']"); if ($n) { $name = $n.InnerText } }
    $code = $name
    if ($CodeField -eq 'partno') { $p = $si.SelectSingleNode("*[local-name()='PARTNO']"); $code = if ($p) { $p.InnerText } else { '' } }
    $code = "$code".Trim()
    if (-not $code) { continue }
    if ($code.Length -gt 64) { $skipped++; continue }
    $bal = $si.SelectSingleNode("*[local-name()='CLOSINGBALANCE']")
    $balText = if ($bal) { $bal.InnerText.Trim() } else { '' }
    if (-not $balText) { [void]$items.Add([ordered]@{ code = $code; quantity = 0 }); continue }
    # "12.500 kgs" / "-3 Nos" / "5 Pcs = 2 Box" (compound units: first part is the base unit)
    $first = ($balText -split '=')[0].Trim()
    $m = [regex]::Match($first, '^(-?[0-9][0-9,]*(?:\.[0-9]+)?)\s*(.*)$')
    if (-not $m.Success) { $skipped++; continue }
    $qty = [double]::Parse(($m.Groups[1].Value -replace ',', ''), [Globalization.CultureInfo]::InvariantCulture)
    $item = [ordered]@{ code = $code; quantity = $qty }
    $u = ConvertTo-SyncUnit $m.Groups[2].Value
    if ($u) { $item.unit = $u }
    [void]$items.Add($item)
  }
  return @{ Items = $items; Skipped = $skipped }
}

# -- sending --------------------------------------------------------------------
function Test-Endpoint([string]$Url) {
  return ($Url -match '^https://[A-Za-z0-9.-]+(:\d+)?/functions/v1/stock-sync$') -or ($Url -match '^http://(localhost|127\.0\.0\.1)(:\d+)?/')
}

function Send-Counts($Config, [string]$Key, $Items, [string]$CountedAt, [bool]$IsDryRun) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $results = @()
  for ($start = 0; $start -lt $Items.Count; $start += $MaxItemsPerCall) {
    $chunk = @($Items[$start..([math]::Min($start + $MaxItemsPerCall, $Items.Count) - 1)])
    $body = [ordered]@{ items = $chunk; dryRun = $IsDryRun }
    if ($CountedAt) { $body.countedAt = $CountedAt }
    if ($Config.looseUnit) { $body.looseUnit = $Config.looseUnit }
    $json = $body | ConvertTo-Json -Depth 5 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    $headers = @{ 'X-Sync-Key' = $Key; 'User-Agent' = "AngadiSync/$AgentVersion" }
    $attempt = 0
    while ($true) {
      $attempt++
      try {
        $res = Invoke-RestMethod -Method Post -Uri $Config.endpoint -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 60
        $results += $res.result
        break
      } catch {
        $status = $null
        if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
        if ($status -eq 401) { throw 'The sync key was refused (revoked or wrong). Create a new key in Admin -> Stock sync and run install.ps1 again.' }
        if ($status -eq 400) { throw ('The stock-sync service refused the data (400): ' + $_.ErrorDetails.Message) }
        if ($status -eq 413) { throw 'The stock report is too large to send (over 1 MB per 5000 rows). Export fewer columns or split the report.' }
        if ($attempt -ge 3) { throw ('Sending failed after 3 tries: ' + $_.Exception.Message) }
        Start-Sleep -Seconds (15 * $attempt)
      }
    }
  }
  return , $results
}

function Get-ItemsHash($Items) {
  $json = $Items | ConvertTo-Json -Depth 4 -Compress
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$json"))) -replace '-', '') } finally { $sha.Dispose() }
}

# -- main -----------------------------------------------------------------------
function Invoke-AngadiSync {
  $script:LogPath = Join-Path $Dir 'sync.log'
  $configPath = Join-Path $Dir 'config.json'
  $keyPath = Join-Path $Dir 'key.dat'
  $statePath = Join-Path $Dir 'state.json'
  if (-not (Test-Path $configPath)) { throw "No config.json in $Dir. Run install.ps1 first." }
  $config = Get-Content $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if (-not (Test-Endpoint $config.endpoint)) { throw "The stock sync address in config.json is not valid: $($config.endpoint)" }
  if (-not (Test-Path $keyPath)) { throw 'No sync key saved. Run install.ps1 again.' }
  $secure = (Get-Content $keyPath -Raw).Trim() | ConvertTo-SecureString
  $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  if ($key -notmatch '^angsync_[A-Za-z0-9_-]{43}$') { throw 'The saved sync key looks wrong. Run install.ps1 again.' }

  $state = @{ hash = ''; sentAt = '' }
  if (Test-Path $statePath) { try { $s = Get-Content $statePath -Raw | ConvertFrom-Json; $state.hash = "$($s.hash)"; $state.sentAt = "$($s.sentAt)" } catch { } }

  $countedAt = $null
  $source = ''
  if ($config.mode -eq 'tally') {
    $url = if ($config.tally.url) { $config.tally.url } else { 'http://localhost:9000' }
    if ($url -notmatch '^http://(localhost|127\.0\.0\.1)(:\d+)?/?$') { throw 'tally.url must be on this computer (http://localhost:9000).' }
    $countedAt = (Get-Date).ToUniversalTime().ToString('o')
    try {
      $reply = Invoke-WebRequest -Uri $url -Method Post -Body (Get-TallyRequest $config.tally.company) -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 120
    } catch {
      throw "Could not reach Tally at $url - is Tally open with the company loaded, and port 9000 switched on? ($($_.Exception.Message))"
    }
    $parsed = ConvertFrom-TallyXml $reply.Content $config.tally.codeField
    $source = "Tally ($url)"
  } else {
    $folder = $config.folder
    if (-not $folder -or -not (Test-Path $folder)) { throw "Export folder not found: $folder" }
    $patterns = @(("$($config.filePattern)" -split ';') | Where-Object { $_.Trim() })
    if (-not $patterns.Count) { $patterns = @('*.xlsx', '*.csv') }
    $file = $patterns | ForEach-Object { Get-ChildItem -Path $folder -Filter $_.Trim() -File -ErrorAction SilentlyContinue } |
      Where-Object { $_.Name -notlike '~$*' } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    if (-not $file) { Write-Log "No export file in $folder yet."; return }
    if ($file.LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddDays(-7)) { Write-Log "Newest file $($file.Name) is older than 7 days - export a fresh stock report." 'WARN'; return }
    $countedAt = $file.LastWriteTimeUtc.ToString('o')
    $cols = if ($config.columns) { $config.columns } else { [pscustomobject]@{ code = ''; quantity = ''; unit = '' } }
    $parsed = ConvertTo-SyncItems (Read-ExportRows $file.FullName) $cols
    $source = $file.Name
  }

  $items = $parsed.Items
  if ($items.Count -eq 0) { Write-Log "No stock rows found in $source." 'WARN'; return }
  $hash = Get-ItemsHash @($items + @($countedAt))
  $recent = $false
  if ($state.sentAt) { try { $recent = ([datetime]::Parse($state.sentAt).ToUniversalTime() -gt (Get-Date).ToUniversalTime().AddHours(-1)) } catch { } }
  if (-not $Force -and -not $DryRun -and $hash -eq $state.hash -and $recent) { Write-Log "No change in $source - nothing sent."; return }

  $results = Send-Counts $config $key $items $countedAt ([bool]$DryRun)
  $matched = 0; $changed = 0; $problems = 0
  foreach ($r in $results) { $matched += $r.summary.matched; $changed += $r.summary.changed; $problems += $r.summary.problems }
  $label = if ($DryRun) { 'TEST (nothing changed)' } else { 'Sent' }
  Write-Log ("{0}: {1} rows from {2} - matched {3}, changed {4}, problems {5}, skipped locally {6}." -f $label, $items.Count, $source, $matched, $changed, $problems, $parsed.Skipped)
  $notFound = @($results | ForEach-Object { $_.problems } | Where-Object { $_ } | Select-Object -First 10 | ForEach-Object { "$($_.code) ($($_.problem))" })
  if ($notFound.Count) { Write-Log ('Not matched (first 10): ' + ($notFound -join ', ')) 'WARN' }
  if (-not $DryRun) {
    @{ hash = $hash; sentAt = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content -Path $statePath -Encoding UTF8
  }
}

if ($env:ANGADI_SYNC_NO_MAIN -ne '1') {
  try {
    if (-not (Test-Path $Dir)) { New-Item -ItemType Directory -Path $Dir | Out-Null }
    Invoke-AngadiSync
  } catch {
    Write-Log $_.Exception.Message 'ERROR'
    exit 1
  }
}
