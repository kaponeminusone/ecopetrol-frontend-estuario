# Cómo ejecutar

Desde `c:\Users\RALSEI\Documents\Code\ECOPETROL`.

## Backend independiente (RDOP)

```powershell
# (opcional) regenerar results/ desde el Excel; -Test corre además pytest
powershell -ExecutionPolicy Bypass -File scripts\backend-pipeline.ps1 -Test
# levantar la API en http://localhost:8000
powershell -ExecutionPolicy Bypass -File scripts\backend-start.ps1
```

Para comprobar que responde: `curl http://localhost:8000/health` y `curl http://localhost:8000/api/dashboard`.

## Frontend de Farid + backend

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-all.ps1   # abre 2 ventanas: backend :8000 y frontend :8080
# o solo el frontend:
powershell -ExecutionPolicy Bypass -File scripts\frontend-start.ps1
```

Frontend en http://localhost:8080. Vite redirige `/api` y `/health` al backend, y la URL de destino se cambia con `VITE_API_URL` en `.env.local`.

> El frontend todavía no consume la API: muestra mocks y el JSON estático. El proxy queda listo para cuando se conecten las vistas.

## Entorno instalado (12/12/2026)

| Componente | Versión / ubicación |
|---|---|
| Python venv | 3.11.9, en `backend-econova\.venv` |
| Rust | 1.100.1 MSVC, instalado con rustup en `%USERPROFILE%\.cargo\bin` |
| Node / npm | Node 22.17 y npm 10.9. El frontend usa `legacy-peer-deps` (`.npmrc`) |
| Excel | Copiado a `backend-econova\` (ignorado por git); sin él, pytest se salta 18 tests |

## Verificación

| Prueba | Resultado |
|---|---|
| pytest | 32/32 |
| cargo test | 27/27 |
| Frontend: vitest | 18/18 |
| Frontend: build | OK |
| Corrida `20261212-083519-24ab6d5` | Mismas cifras que el guion (P0 4.440 M COP, P2 libera 315 M COP en promedio) |
