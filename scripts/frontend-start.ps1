# Arranca el frontend (TanStack Start + Vite) en modo desarrollo.
# Uso: .\frontend-start.ps1   (desde cualquier carpeta)
$ErrorActionPreference = "Stop"

$frontend = Join-Path $PSScriptRoot "..\frontend-farid" | Resolve-Path
Set-Location $frontend
Write-Host "Frontend: $frontend"

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "npm no esta en el PATH. Instala Node.js 22+."
    exit 1
}

if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    # --legacy-peer-deps: npm 10.9 falla con "Cannot read properties of null (reading 'edgesOut')"
    # al resolver peers de este arbol (el proyecto viene de bun, que resuelve peers distinto).
    Write-Host "node_modules no existe: ejecutando npm install --legacy-peer-deps..."
    npm install --legacy-peer-deps
    if ($LASTEXITCODE -ne 0) {
        Write-Error "npm install fallo (codigo $LASTEXITCODE)."
        exit $LASTEXITCODE
    }
}

Write-Host "Iniciando npm run dev (proxy /api y /health -> http://localhost:8000)..."
npm run dev
