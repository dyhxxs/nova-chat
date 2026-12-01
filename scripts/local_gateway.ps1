param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runner = Join-Path $PSScriptRoot 'run_local_gateway.ps1'

if ($Stop) {
  & (Join-Path $PSScriptRoot 'stop_gateway_supervisor.ps1')
  exit 0
}

$listener = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
  $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 5
  if (-not $health.ok -or $health.service -ne 'nova-chat-gateway') { throw 'Port 8787 is occupied by another service.' }
  Write-Output 'Nova Chat is already running: http://127.0.0.1:8787/'
  exit 0
}
if (-not (Test-Path -LiteralPath (Join-Path $root 'services/gateway/dist/index.js'))) {
  throw 'Run npm run build before starting the local gateway.'
}
if (-not (Test-Path -LiteralPath (Join-Path $root 'apps/mobile/dist/web/index.html'))) {
  throw 'Run npm run build:web before starting the local website.'
}

# WMI starts the hidden runner outside the calling terminal's process tree.
$commandLine = '"' + (Join-Path $PSHOME 'powershell.exe') + '" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $runner + '"'
$launch = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $commandLine; CurrentDirectory = $root }
if ($launch.ReturnValue -ne 0) { throw "Background launch failed (Win32 error $($launch.ReturnValue))." }

foreach ($attempt in 1..30) {
  Start-Sleep -Milliseconds 500
  try {
    $ready = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/readyz' -TimeoutSec 2
    if ($ready.ok -and $ready.service -eq 'nova-chat-gateway') {
      Write-Output 'Nova Chat started: http://127.0.0.1:8787/'
      Write-Output 'The hidden supervisor keeps running after this command exits. Start again after signing out or rebooting.'
      exit 0
    }
  } catch {}
}
throw 'Gateway did not become ready. Check .run/gateway-supervisor.err.log.'
