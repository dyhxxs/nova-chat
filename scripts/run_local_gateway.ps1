$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$run = Join-Path $root '.run'
New-Item -ItemType Directory -Force -Path $run | Out-Null
Set-Location -LiteralPath $root
$node = (Get-Command node.exe -ErrorAction Stop).Source
& $node (Join-Path $PSScriptRoot 'gateway_supervisor.mjs') 1>> (Join-Path $run 'gateway-supervisor.out.log') 2>> (Join-Path $run 'gateway-supervisor.err.log')
exit $LASTEXITCODE
