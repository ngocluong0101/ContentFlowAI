# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Installs everything into the project folder. Usage: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 [-Whisper]
param([switch]$Whisper)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Invoke-Checked([string]$File, [string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $File $($Arguments -join ' ')" }
}

# "py" is the official launcher; "python" may be the Microsoft Store placeholder.
$python = $null
foreach ($candidate in @(@('py', '-3.12'), @('py', '-3.13'), @('py', '-3.11'), @('python'))) {
    if (-not (Get-Command $candidate[0] -ErrorAction SilentlyContinue)) { continue }
    $extra = @($candidate | Select-Object -Skip 1)
    try {
        & $candidate[0] @extra -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>$null
        if ($LASTEXITCODE -eq 0) { $python = $candidate; break }
    } catch { }
}
if (-not $python) { throw 'Python 3.11+ is required: winget install Python.Python.3.12' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 18+ is required: winget install OpenJS.NodeJS.LTS' }

Write-Host '==> Backend'
$venv = 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $venv)) {
    Invoke-Checked $python[0] (@($python | Select-Object -Skip 1) + @('-m', 'venv', 'backend\.venv'))
}
Invoke-Checked $venv @('-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'backend\requirements.txt', '-c', 'backend\constraints.txt')
if ($Whisper) {
    Write-Host '==> Faster Whisper'
    Invoke-Checked $venv @('-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'backend\requirements-whisper.txt')
}

Write-Host '==> Frontend'
Push-Location frontend
try {
    Invoke-Checked 'npm.cmd' @('ci', '--no-audit', '--no-fund')
    Invoke-Checked 'npm.cmd' @('run', 'build')
} finally { Pop-Location }

Write-Host '==> Database'
Push-Location backend
try { Invoke-Checked '.venv\Scripts\python.exe' @('-m', 'app.cli', 'migrate') } finally { Pop-Location }

if ((Test-Path 'tools\ffmpeg\bin\ffmpeg.exe') -or (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host '==> FFmpeg: found'
} else {
    Write-Host '==> FFmpeg is missing. Install it with: winget install Gyan.FFmpeg, then open a new terminal.'
}
Write-Host 'Done. Run scripts\start.ps1 to open the app.'
