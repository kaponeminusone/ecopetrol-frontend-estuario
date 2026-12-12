# Arranca el backend Rust (Axum) sirviendo backend-econova/results/ en http://localhost:8000
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\backend-start.ps1 [-Port 8000]
# Detener: Ctrl+C
param(
    [int]$Port = 8000
)
$ErrorActionPreference = 'Stop'

$Root       = Split-Path -Parent $PSScriptRoot           # ...\ECOPETROL
$Backend    = Join-Path $Root 'backend-econova'
$Crate      = Join-Path $Backend 'backend'
$Results    = Join-Path $Backend 'results'

if (-not (Test-Path (Join-Path $Results 'meta.json'))) {
    throw "No existe $Results\meta.json. Ejecuta primero scripts\backend-pipeline.ps1"
}

# cargo: del PATH o, como respaldo, la ruta completa de rustup
$Cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
if (-not $Cargo) { $Cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe' }
if (-not (Test-Path $Cargo)) { throw "No se encuentra cargo ($Cargo). Instala Rust con rustup." }

$env:RESULTS_PATH = $Results
$env:PORT = "$Port"

Push-Location $Crate
try {
    Write-Host "RESULTS_PATH=$Results  PORT=$Port"
    Write-Host "Backend en http://localhost:$Port  (Ctrl+C para detener)"
    & $Cargo run --release
}
finally {
    Pop-Location
}
