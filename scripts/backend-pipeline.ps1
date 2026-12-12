# Ejecuta el pipeline de analytics/ (Python) y regenera backend-econova/results/.
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\backend-pipeline.ps1 [-Test]
#   -Test  ejecuta además pytest analytics/tests
param(
    [switch]$Test
)
$ErrorActionPreference = 'Stop'

$Root    = Split-Path -Parent $PSScriptRoot              # ...\ECOPETROL
$Backend = Join-Path $Root 'backend-econova'
$Excel   = Join-Path $Root 'Hackathon_Datos_Reto_de_Bodegas.xlsx'
$Venv    = Join-Path $Backend '.venv'
$Py      = Join-Path $Venv 'Scripts\python.exe'

if (-not (Test-Path $Excel)) { $Excel = Join-Path $Backend 'Hackathon_Datos_Reto_de_Bodegas.xlsx' }
if (-not (Test-Path $Excel)) { throw "No se encuentra el Excel en $Root ni en $Backend" }

if (-not (Test-Path $Py)) {
    Write-Host "Creando venv en $Venv ..."
    & py -3.11 -m venv $Venv
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el venv (se requiere Python 3.11: py -3.11)' }
    & $Py -m pip install --upgrade pip
    & $Py -m pip install -r (Join-Path $Backend 'analytics\requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'pip install falló' }
}

# Activar el venv (para que cualquier subproceso use el mismo intérprete)
. (Join-Path $Venv 'Scripts\Activate.ps1')

Push-Location $Backend
try {
    Write-Host "Ejecutando pipeline con $Excel ..."
    & $Py analytics/run.py --excel $Excel --out results/
    if ($LASTEXITCODE -ne 0) { throw "El pipeline terminó con código $LASTEXITCODE" }

    if ($Test) {
        & $Py -m pytest analytics/tests
        if ($LASTEXITCODE -ne 0) { throw "pytest terminó con código $LASTEXITCODE" }
    }

    $runId = & $Py -c "import json;print(json.load(open('results/meta.json',encoding='utf-8'))['manifest']['run_id'])"
    Write-Host "OK. results/ generado. run_id = $runId"
    Write-Host 'Si el backend ya está corriendo, reinícialo para que cargue la corrida nueva.'
}
finally {
    Pop-Location
    if (Get-Command deactivate -ErrorAction SilentlyContinue) { deactivate }
}
