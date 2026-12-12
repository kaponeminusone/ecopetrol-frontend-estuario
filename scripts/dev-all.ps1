# Abre backend y frontend en ventanas separadas de PowerShell.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\dev-all.ps1
# Cada ventana queda abierta (-NoExit); cierra la ventana o usa Ctrl+C para detener cada servicio.
$ErrorActionPreference = "Stop"

$backendScript  = Join-Path $PSScriptRoot "backend-start.ps1"
$frontendScript = Join-Path $PSScriptRoot "frontend-start.ps1"

foreach ($s in @($backendScript, $frontendScript)) {
    if (-not (Test-Path $s)) { throw "No se encuentra $s" }
}

Write-Host "Abriendo backend  (http://localhost:8000)..."
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$backendScript`""
)

Write-Host "Abriendo frontend (Vite dev server; proxy /api y /health -> :8000)..."
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$frontendScript`""
)

Write-Host "Listo. Revisa las dos ventanas nuevas."
