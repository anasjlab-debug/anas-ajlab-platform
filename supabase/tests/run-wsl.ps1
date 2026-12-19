$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
if ($null -eq $wsl) {
  throw "WSL is required for the Linux-only database suite. Install/configure WSL with PostgreSQL 16, then retry."
}

$windowsRoot = $root.Replace("\", "/")
$linuxRoot = (& $wsl.Source wslpath -a $windowsRoot)
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($linuxRoot)) {
  throw "Could not translate the repository path into WSL."
}
$linuxRoot = $linuxRoot.Trim()
$quotedRoot = "'" + $linuxRoot.Replace("'", "'\''") + "'"
$command = "cd $quotedRoot && bash supabase/tests/run.sh"
& $wsl.Source --exec bash -lc $command
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
