# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Starts the API and the worker in this window. Ctrl+C stops both.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\backend')
$python = Join-Path (Get-Location) '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw 'Not installed yet. Run scripts\setup.ps1 first.' }
if (-not (Test-Path '..\frontend\dist\index.html')) { throw 'The interface is not built. Run scripts\setup.ps1 first.' }

$env:PYTHONUTF8 = '1'
$port = & $python -c 'from app.core.config import get_settings as s; print(s().port)'
$url = "http://127.0.0.1:$port"
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $port is in use. The app may already be running, or set CONTENTFLOW_PORT in .env."
}

& $python -m app.cli migrate
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }

$api = Start-Process $python -ArgumentList '-m', 'app.cli', 'serve' -NoNewWindow -PassThru
$worker = Start-Process $python -ArgumentList '-m', 'app.worker' -NoNewWindow -PassThru
try {
    foreach ($attempt in 1..60) {
        try { Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 500 }
        if ($api.HasExited) { throw 'The backend did not start.' }
    }
    Write-Host "ContentFlow AI: $url (Ctrl+C to stop)"
    if (-not $env:NO_BROWSER) { Start-Process $url }
    while (-not ($api.HasExited -or $worker.HasExited)) { Start-Sleep -Seconds 1 }
    Write-Host 'Stopping: you closed the app, or one of its processes ended.'
} finally {
    # Ctrl+C already reaches both processes; give a running upload time to finish.
    foreach ($process in @($api, $worker)) {
        if (-not $process.HasExited -and -not $process.WaitForExit(20000)) { Stop-Process -Id $process.Id -Force }
    }
}
