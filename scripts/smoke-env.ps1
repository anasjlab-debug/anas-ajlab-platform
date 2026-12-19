$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$buildId = Join-Path $root ".next\BUILD_ID"
if (-not (Test-Path -LiteralPath $buildId)) {
  throw "Production build not found. Run 'npm run build' before starting the smoke environment."
}

$nodeCommand = Get-Command node -CommandType Application -ErrorAction Stop
$node = $nodeCommand.Source
$tempRoot = Join-Path $env:TEMP "anas-ajlab-smoke"
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
$mockPidFile = Join-Path $tempRoot "mock.pid"
$nextPidFile = Join-Path $tempRoot "next.pid"
if ((Test-Path -LiteralPath $mockPidFile) -or (Test-Path -LiteralPath $nextPidFile)) {
  throw "Smoke PID files already exist under $tempRoot. Run scripts/smoke-stop.ps1 and retry."
}

$oldEnvironment = @{
  NEXT_PUBLIC_SUPABASE_URL = $env:NEXT_PUBLIC_SUPABASE_URL
  NEXT_PUBLIC_SUPABASE_ANON_KEY = $env:NEXT_PUBLIC_SUPABASE_ANON_KEY
  NEXT_PUBLIC_SITE_URL = $env:NEXT_PUBLIC_SITE_URL
  CRON_SECRET = $env:CRON_SECRET
}

try {
  $env:NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321"
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-for-smoke-test-only-0123456789"
  $env:NEXT_PUBLIC_SITE_URL = "http://localhost:3100"
  $env:CRON_SECRET = "smoke-secret"

  $mock = Start-Process -FilePath $node -ArgumentList @("scripts/mock-supabase.mjs") `
    -WorkingDirectory $root -RedirectStandardOutput (Join-Path $tempRoot "mock.log") `
    -RedirectStandardError (Join-Path $tempRoot "mock-error.log") -PassThru
  Start-Sleep -Milliseconds 500
  if ($mock.HasExited) {
    throw "Mock Supabase exited during startup. Check $(Join-Path $tempRoot 'mock-error.log')."
  }
  Set-Content -LiteralPath $mockPidFile -Value $mock.Id

  $next = Start-Process -FilePath $node -ArgumentList @("node_modules/next/dist/bin/next", "start", "-p", "3100") `
    -WorkingDirectory $root -RedirectStandardOutput (Join-Path $tempRoot "next.log") `
    -RedirectStandardError (Join-Path $tempRoot "next-error.log") -PassThru
  Start-Sleep -Milliseconds 500
  if ($next.HasExited) {
    throw "Next.js exited during startup. Check $(Join-Path $tempRoot 'next-error.log')."
  }
  Set-Content -LiteralPath $nextPidFile -Value $next.Id
} catch {
  foreach ($process in @($next, $mock)) {
    if ($null -ne $process -and -not $process.HasExited) {
      Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
    }
  }
  Remove-Item -LiteralPath $mockPidFile, $nextPidFile -Force -ErrorAction SilentlyContinue
  throw
} finally {
  foreach ($name in $oldEnvironment.Keys) {
    $previous = $oldEnvironment[$name]
    if ($null -eq $previous) {
      Remove-Item "Env:\$name" -ErrorAction SilentlyContinue
    } else {
      Set-Item "Env:\$name" -Value $previous
    }
  }
}

Write-Output "Mock Supabase and Next.js started. Logs and PID files: $tempRoot"
