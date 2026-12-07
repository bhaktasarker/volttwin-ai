$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir 'new-energy-twin-backend'
$FrontendDir = Join-Path $RootDir 'frontend'
$UvicornExe = Join-Path $BackendDir '.venv\Scripts\uvicorn.exe'

Write-Host 'Starting Node Telemetry Server (port 4001)...'
$nodeProc = Start-Process -FilePath 'node' -ArgumentList 'server.js' -WorkingDirectory $BackendDir -PassThru -NoNewWindow

Write-Host 'Starting Python FastAPI ML Forecast Server (port 8000)...'
$pyProc = Start-Process -FilePath $UvicornExe -ArgumentList 'main:app', '--host', '127.0.0.1', '--port', '8000' -WorkingDirectory $BackendDir -PassThru -NoNewWindow

Write-Host 'Starting Next.js Frontend (port 3000)...'
$nextProc = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'dev' -WorkingDirectory $FrontendDir -PassThru -NoNewWindow

Write-Host ''
Write-Host 'All services launching:'
Write-Host '  Frontend (Next.js):  http://localhost:3000'
Write-Host '  Telemetry Backend:   http://127.0.0.1:4001/health'
Write-Host '  ML Forecast Backend: http://127.0.0.1:8000/health'
Write-Host 'Press Ctrl+C to stop all services.'

try {
  Wait-Process -Id $nodeProc.Id, $pyProc.Id, $nextProc.Id
} finally {
  foreach ($p in @($nodeProc, $pyProc, $nextProc)) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
}
