# Runs the automated test suite and prints a compact summary.
#
# vitest must be started from a path whose drive letter is in its canonical (upper) case on Windows;
# with a lower-case drive letter modules are loaded twice and every suite fails with
# "Cannot read properties of undefined (reading 'config')". This script normalises the location first.
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Filter)
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$root = $root.Substring(0, 1).ToUpper() + $root.Substring(1)
Set-Location $root
$env:NO_COLOR = '1'
& npx vitest run @Filter 2>&1 | ForEach-Object { "$_" }
exit $LASTEXITCODE
