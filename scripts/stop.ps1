# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Asks the running API and worker to stop. An upload in progress is finished first.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\backend')
$python = Join-Path (Get-Location) '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw 'Not installed yet. Run scripts\setup.ps1 first.' }
$env:PYTHONUTF8 = '1'
& $python -m app.cli stop
exit $LASTEXITCODE
