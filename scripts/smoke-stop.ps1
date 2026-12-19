$ErrorActionPreference = "Stop"

$tempRoot = Join-Path $env:TEMP "anas-ajlab-smoke"
$node = (Get-Command node -CommandType Application -ErrorAction Stop).Source
$expectedCommands = @{
  "mock.pid" = "scripts/mock-supabase.mjs"
  "next.pid" = "node_modules/next/dist/bin/next start -p 3100"
}

foreach ($entry in $expectedCommands.GetEnumerator()) {
  $pidFile = Join-Path $tempRoot $entry.Key
  if (-not (Test-Path -LiteralPath $pidFile)) {
    continue
  }

  $targetPid = 0
  if (-not [int]::TryParse((Get-Content -LiteralPath $pidFile -Raw).Trim(), [ref]$targetPid)) {
    throw "Invalid PID in $pidFile; the file was left untouched."
  }

  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $targetPid" -ErrorAction Stop
  if ($null -ne $process) {
    $matchesNode = $process.ExecutablePath -eq $node
    $matchesCommand = $process.CommandLine -and $process.CommandLine.Replace("\", "/").Contains($entry.Value)
    if (-not ($matchesNode -and $matchesCommand)) {
      Write-Warning "PID $targetPid no longer identifies the expected smoke process; leaving it running."
      continue
    }
    Stop-Process -Id $targetPid
  }

  Remove-Item -LiteralPath $pidFile -Force
}

Write-Output "Smoke processes stopped. Logs remain under $tempRoot."
