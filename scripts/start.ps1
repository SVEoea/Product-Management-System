param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8000
)

$projectRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $projectRoot 'app\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the virtual environment and install app/requirements.txt first. See README.md.'
}

$localConfig = Join-Path $projectRoot 'app\.env.local.ps1'
if (Test-Path -LiteralPath $localConfig) {
    . $localConfig
}

Push-Location -LiteralPath $projectRoot
try {
    & $python -m uvicorn app.main:app --host 127.0.0.1 --port $Port
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
