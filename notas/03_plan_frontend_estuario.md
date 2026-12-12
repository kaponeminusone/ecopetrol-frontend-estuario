# Plan: conectar `frontend-estuario` al backend RDOP

> **Estado:** plan, sin implementar. `frontend-estuario` queda intacto hasta que se apruebe.
> **Alcance:** solo el backend RDOP (`backend-econova`). Las piezas de Farid (proveedores IA, reporte de fallas, alerta sonora, bomba 3D detallada) se decidirán después y se anotarán en este documento.
> **Modelos 3D:** se reutilizan los 5 que existen (`pump`, `tank`, `shell`, `plate`, `cabinet`) aunque no representen bien el equipo. No se diseñan modelos nuevos todavía.

---

## 1. Qué es hoy `frontend-estuario`

- **Stack:** React 18 + Vite 5 + Three.js (`@react-three/fiber`/`drei`) + Recharts 3. JavaScript sin TypeScript. Navega por hash (`#/planta`, `#/maquina/BC-101`, …).
- **Datos:** todo sale de `src/data.js`, con PRNG determinista y valores inventados. **No hay ninguna llamada HTTP.**
- **Pronóstico:** `src/forecast.js` calcula Holt en el navegador sobre consumos inventados.

| Página | Qué muestra | Datos que consume (`data.js`) |
|---|---|---|
| **Planta** (`pages/Planta.jsx`) | Carrusel 3D de máquinas por planta, prioridad, alarma y cajón de flota | `PLANTS`, `MACHINES`, `health`, `downSince`, `lossPerHour` |
| **Máquina** (`pages/Maquina.jsx`) | Despiece 3D con salud por pieza, mapa de cascada y ficha | `components[].health`, `cascade[]`, `lossPerHour` |
| **Ficha** (`components/MachineInfo.jsx`) | Referencia, mantenimiento, repuesto, pérdida por demora, modelo de predicción, stock | `sparesFor()`, `WORK_ORDERS`, `rul`, `confidence` |
| **Inventario** (`pages/Inventario.jsx`) | Tabla de repuestos, filtros inteligentes, selección para pedido/reserva, CSV y vista previa 3D | `SPARES` (25 inventados): `qty`, `min`, `cost`, `lead`, `expiry`, `location`, `supplier`, `altSupplier`, `history` |
| **Registro** (`pages/Historial.jsx`) | Incidencias e intervenciones estilo GitHub, línea de tiempo, checklist y comentarios | `WORK_ORDERS`, `PEOPLE` |
| **Dashboards** (`pages/Dashboards.jsx`) | Producción diaria, OEE, pérdidas evitadas, capital en repuestos, precisión del pronóstico, demanda por referencia y escenarios | `DAILY`, `MONTHLY`, `INVENTORY`, `SPARES` + Holt |
| **Transversal** (`App.jsx`, `CommandPalette.jsx`) | Alarma con pitido, "Simular una falla" (`simulateFailure`), búsqueda con Ctrl K | `isPriority`, `priorityScore` |

## 2. Reglas que rigen la integración

Vienen del `CLAUDE.md` del backend y de `docs/api/README.md`.

1. **No inventar datos.** Lo que el Excel no trae se muestra como «No disponible» o «Pendiente de datos», o se retira de la vista. Nunca se rellena con números.
2. **Cada cifra lleva su etiqueta:** `OBSERVADO`, `CALCULADO`, `PREDICCIÓN`, `SIMULACIÓN` o `HIPOTÉTICO`. Se muestra como un chip pequeño.
3. **`value: null` nunca se pinta como 0.** `status` y `note` dicen por qué falta.
4. **Moneda COP.** El frontend hoy dice USD y miles de USD; todo pasa a COP con abreviatura `M COP`.
5. **Fecha de corte de los datos:** 30/11/2026 (recomendaciones al 01/12/2026). El reloj en vivo solo se usa para la capa de simulación (Fase 3).
6. **No se suman unidades de materiales distintos:** se agrega en COP o en conteos.
7. **El pronóstico lo da el backend.** Se retira Holt del navegador porque no está validado frente a los benchmarks; se usan `series.forecasts` (media y q10–q90).

---

## 3. Mapeo de entidades

### 3.1 Planta → agrupación por criticidad (decisión D1)

El Excel no tiene plantas. Se recomienda agrupar los 74 equipos `ACT-xxx` por la clase de su material, que es un dato real y además encaja con el selector A/B/C que ya existe.

| Selector | Agrupa | Equipos |
|---|---|---|
| A · Disponibilidad operativa | Clase A | 20 |
| B · Seguridad de procesos | Clase B | 20 |
| C · Mantenimiento y paradas | Clases C, D y E | 4 + 15 + 15 = 34 |

La alternativa es agrupar por tipo de equipo (rotativos, estáticos, eléctricos). Los 26 materiales de clase C **sin equipo** solo aparecen en Inventario.

### 3.2 Máquina ↔ equipo `ACT-xxx`

Puente real: `Catalogo.id_equipo`. Cada equipo tiene exactamente un material con el mismo número (`ACT-007` ↔ `MAT-007`).

| Campo del FE | Origen en el backend | Estado |
|---|---|---|
| `id` / `tag` | `equipment_id` (ACT-xxx) | Existe en `materials/{id}`; falta la lista de equipos → **endpoint nuevo `/api/assets`** |
| `name` | `equipment_type` + material ("Bomba ACT-007 · Rodamiento especial") | Existe |
| `type` (modelo 3D) | `equipment_type` → modelo, según la tabla 3.3 | Mapeo en el frontend |
| `area` | Clase y criticidad (`critical_operational` / `critical_process`) | Existe |
| `components[].health`, `health`, `worst` | Sin datos de condición | **Fase 1:** «Sin telemetría». **Fase 3:** estado SIMULACIÓN del backend |
| `rul`, `confidence`, "Gradient Boosting de vida útil" | Sin datos de fallas | Se retira. En su lugar, tarjeta «Pendiente de datos» (módulos `survival` y `health_score` de `/api/meta`) |
| `lossPerHour`, pérdida por demora | Sin costo de parada | Se retira. Opcional: tasa $/h que escribe el usuario, rotulada HIPOTÉTICO |
| `downSince` | — | Fase 3 (daño simulado o desconexión de la ESP32) |
| `lastMaint` | Último plan con `fecha_ejecucion` del material (hoja `Planes`) | Requiere `/api/assets` o `/api/plans` |
| `cascade[]` | No hay relaciones en el Excel | Fase 3: grafo declarado a mano, HIPOTÉTICO |
| `similar` | Equipos del mismo `equipment_type` | Se calcula desde `/api/assets` |

### 3.3 Tipo de equipo → modelo 3D (provisional, decisión D2)

| `equipment_type` | Equipos | Modelo | Parte resaltada por defecto |
|---|---|---|---|
| Bomba | 7 | `pump` | Según el material (tabla 3.4) |
| Motor eléctrico | 7 | `pump` | `motor` |
| Compresor | 4 | `pump` | `impeller` |
| Ventilador | 10 | `pump` | `motor` |
| Intercambiador | 5 | `shell` | `bundle` |
| Válvula de control | 18 | `tank` | `nozzles` |
| Instrumento de presión | 11 | `plate` | `ports` |
| Sistema de protección | 12 | `cabinet` | `breakers` |

### 3.4 Material → pieza del modelo (para resaltar el repuesto asociado)

La tabla vive en un archivo de configuración (`src/api/mapping.js`). Si la descripción no tiene pieza en ese modelo, se resalta la parte por defecto de la tabla 3.3.

| Descripción del material | pump | shell | tank | plate | cabinet |
|---|---|---|---|---|---|
| Rodamiento especial | bearing | — | — | — | fans |
| Sello mecánico / Junta industrial / Juego de juntas de parada | seal | channel | manway | pack | door |
| Cartucho de bomba / Kit de reparación mayor | impeller | bundle | shell | pack | drive |
| Conjunto de acoplamiento | coupling | — | — | — | — |
| Módulo de variador / Fusible / Conjunto de conexión / Módulo de protección | motor | — | — | — | drive / breakers |
| Conjunto de válvula / Reparación de válvula / Kit de actuador | casing | cover | nozzles | ports | — |
| Detector / Transmisor de presión / Kit de calibración | — | — | nozzles | ports | breakers |
| Elemento filtrante / Kit de empaques / Perno / Kit preventivo / Elemento programado / Conjunto de intercambiador | base | saddles | saddles | bars | enclosure |

> Nota: los datos del reto son sintéticos (por ejemplo, un "Sello mecánico" asignado a una "Válvula de control"). El mapeo es visual, no técnico.

### 3.5 Repuesto (`SPARES`, 25 inventados) → Material (`MAT-001`…`MAT-100`)

| Campo del FE | Backend | Etiqueta / estado |
|---|---|---|
| `code` | `material_id` | — |
| `name` | `description` (+ `part_number`, `brand`) | OBSERVADO |
| `type`, `part` | `equipment_type` → tablas 3.3 y 3.4; sin equipo → «Sin equipo asociado» | — |
| `qty` | `stock_last` (`/api/materials`) | OBSERVADO al 30/11/2026 |
| `min` | `s` de la política elegida (P2 por defecto) en `/api/recommendations`, con el PP vigente (`reference_rule.pp`) al lado | PREDICCIÓN |
| — (nuevo) | `S`, `position` (físico + tránsito), `suggested_qty`, `order_by`, `action` | PREDICCIÓN |
| `cost` | `catalog.unit_cost_cop` | OBSERVADO, COP |
| `lead` | `lead_time.p50_days` / `p90_days` / `source` (empirical o nominal) | CALCULADO |
| `supplier` | `catalog.supplier_id` (PV-xx) | OBSERVADO |
| `altSupplier` | Candidatos de la misma familia → **endpoint nuevo `/api/materials/{id}/suppliers`** | HIPOTÉTICO |
| `expiry` | No existe | Se retira la columna y el filtro «Caduca» |
| `location` | No existe | Se retira la columna |
| `history` / `consumption` | `series.observed[].demand` y `served` (60 meses) | OBSERVADO |
| `forecast` / `forecastFull` | `series.forecasts[]` (modelo, media, q10/q50/q90) y `simulated.{P0_sim,P1,P2}` | PREDICCIÓN / SIMULACIÓN |
| `compatibles` | `equipment_id` (un solo equipo) | — |
| — (nuevo) | `class`, `family`, `pattern`, `opportunity_count`, `capital_last` | — |

### 3.6 Orden de trabajo (`WORK_ORDERS`) → Planes + Órdenes de compra (+ eventos en vivo)

El Excel no tiene incidencias ni técnicos. El Registro pasa a mostrar tres flujos reales.

**Intervenciones = hoja `Planes`.** Son 143: 87 de mantenimiento programado y 56 de parada de planta (99 ejecutados, 27 pendientes, 17 cancelados).
- Pendiente = abierta; ejecutado o cancelado = cerrada.
- Las etapas pasan a ser: Planificado (`fecha_planificacion`) → Programado (`fecha_programada`) → Compra (OC con ese `id_plan`) → Ejecutado o Cancelado.

**Compras = hoja `Compras`.** Son 411 OC (26 abiertas). Línea de tiempo: emitida → prometida → recibida, con el lead time real y el retraso frente a la fecha prometida.

**Incidencias = eventos en vivo** (daño, desconexión de la ESP32, reparación). Llegan en la Fase 3 y se rotulan SIMULACIÓN.

**Sin respaldo en los datos:** asignados, avatares (`PEOPLE`), comentarios y checklist. Se ocultan, o quedan como notas locales del navegador marcadas «local».

**Requiere** endpoints globales **nuevos**: `/api/plans` y `/api/purchase-orders`. Hoy solo existen por material.

---

## 4. Mapeo por página

### Planta

**Fase 1:**
- Carrusel con los equipos del grupo elegido.
- Estado de cada equipo derivado de **riesgo de inventario** (CALCULADO) en lugar de salud:

  | Estado | Cuándo |
  |---|---|
  | Crítico | Oportunidad `stockout_risk_ab` del material o recomendación `order` con `order_by` vencido |
  | Alerta | Recomendación `order` |
  | Vigilancia | Exceso o sin movimiento |
  | Operativo | Ninguno de los anteriores |

- El chip dice «Riesgo de repuesto», no «Salud».

**Fase 3:**
- Salud y parada simuladas desde `/api/live/assets`.
- La alarma y "Simular una falla" llaman a `POST /api/live/assets/{id}/damage`.

### Máquina (despiece, ficha y cascada)

**Despiece:**
- Resalta la pieza ligada al material.
- Fase 1: salud por pieza «Sin telemetría». Fase 3: SIMULACIÓN.

**Ficha:**
- **Repuesto:** `detail.catalog`, `lead_time` y la recomendación del material.
- **Reposición estimada:** si hay stock, inmediata; si no, `lead_time.p50_days` (P90 como peor caso).
- **Mantenimiento:** último plan ejecutado y planes pendientes (`/api/materials/{id}/plans`).
- **Stock:** `series.observed` + `forecasts` con banda q10–q90.
- **Modelo:** tarjeta «Modelo de demanda» con el `forecast_model` de `detail.policies[]` y el nivel de servicio. La vida útil queda como «Pendiente de datos».

**Cascada:**
- Fase 1: oculta o vacía con «Pendiente de datos».
- Fase 3: `/api/live/cascade`, HIPOTÉTICO.

### Inventario

**Tabla:** 100 materiales desde `/api/materials`, con búsqueda `q`, filtros `class` y `family`, y orden `sort`.

**Columnas:**
- código
- descripción
- clase
- equipo / modelo
- proveedor
- stock frente a `s` / `S`
- lead time
- acción sugerida

**Filtros inteligentes** (sustituyen a los inventados):

| Filtro nuevo | Fuente |
|---|---|
| Pedir ya | `action=order` |
| Revisar OC | `review_open_order` |
| Reducir / exceso | `reduce` y oportunidades `excess` |
| Sin movimiento 6 m | `no_movement` |
| Riesgo de ruptura A/B | `stockout_risk_ab` |
| Reposición lenta | `lead_time.p90_days` > 120 |
| Requiere aprobación técnica | `requires_technical_approval` |

"Proveedor único" se retira: en el Excel todos los materiales tienen un solo proveedor.

**Panel de selección:**
- "Crear pedido" usa `suggested_qty` y `value_cop` de la recomendación (antes usaba `min·2 − qty`).
- "Reservar" queda solo local.
- "Exportar" usa `/api/recommendations/export`, o un CSV local de la vista.

**Vista previa:**
- Modelo 3D con la pieza resaltada.
- Ficha de catálogo.
- Gráfica de demanda observada + pronóstico.
- Oportunidades del material (`/api/opportunities?material_id=`) con sus registros de origen (`/api/opportunities/{id}`).
- OC (`/purchase-orders`) y planes (`/plans`).

### Registro

Planes y OC globales, con filtros por estado, tipo y material, más los eventos en vivo de la Fase 3. Detalle de la sección 3.6.

### Dashboards

Se sustituyen las métricas inventadas por los KPIs del backend:

| Tarjeta / gráfica actual | Pasa a ser | Endpoint |
|---|---|---|
| Producción estimada | Capital inmovilizado al cierre (4.715 M) y promedio (4.440 M) | `/api/dashboard` → `current` |
| Eficiencia OEE | Fill rate valorizado y A/B por escenario | `/api/dashboard` → `service` |
| Pérdidas evitadas | Capital liberado por P1/P2 (promedio y cierre) | `/api/dashboard` → `released` |
| Capital en repuestos (sparkline) | Excedente al cierre y sin movimiento | `/api/dashboard` → `current` |
| Precisión del pronóstico | WAPE de LightGBM frente al mejor benchmark | `/api/validation/forecast` |
| Gráfica "Producción con y sin modelo" | Capital mensual P0_obs (sólida), P0_sim (punteada), P1 y P2 sobre dic 2025 → nov 2026 | `/api/policies/compare?class_group=` |
| Gráfica "Evolución del inventario" | Frontera capital frente a fill rate, o la misma serie con el selector de clase | `/api/policies/frontier` |
| Pronóstico de demanda por referencia | Selector de 100 materiales: demanda observada + `forecasts` con banda q10–q90 (sin Holt) | `/api/materials/{id}/series` |
| Predicción del mes (escenarios) | What-if HIPOTÉTICO (retraso de proveedor y demanda ×N) con la banda "ESCENARIO HIPOTÉTICO" | `/api/whatif/options`, `/api/whatif` |
| — (nuevo) | Top oportunidades y recomendaciones al 01/12/2026 (31 pedir, 14 revisar, 28 reducir) | `/api/dashboard` → `top_opportunities`, `/api/recommendations` |
| — (nuevo) | Tarjetas «Pendiente de datos» (`survival`, `probsp`, `health_score`, `lost_profit`) | `/api/meta` → `modules` |

### Transversal

- **Búsqueda (Ctrl K):** equipos ACT, materiales MAT, oportunidades, proveedores PV y planes.
- **Pie o encabezado:** `run_id` y fecha de corte (`/api/meta`). Si el backend responde 503, pantalla «El análisis aún no se ha ejecutado».

---

## 5. Lo que hay que agregar al backend

Se sigue el flujo del repo: Python exporta a `results/`, Rust sirve, se actualiza `openapi.yaml` y se añaden tests. Rust se rige por las reglas del `CLAUDE.md`: sin `unwrap`, crates permitidos, y `fmt`/`clippy`/`test` en verde.

### Batch (CALCULADO, Fase 2)

| Endpoint nuevo | Contenido | Origen |
|---|---|---|
| `GET /api/assets` · `/{id}` | Los 74 equipos: `equipment_id`, tipo, clase, criticidad, `material_id`, descripción, proveedor, LT P50/P90, stock y posición al cierre, `s`/`S` de P1/P2, acción recomendada, ids de oportunidades, último plan ejecutado y planes pendientes | `analytics/` nuevo `assets.py` |
| `GET /api/suppliers` · `/{id}` | Ficha del proveedor: número de OC, LT P50/P90, % a tiempo, retraso mediano, familias y materiales que surte | `suppliers.py` |
| `GET /api/materials/{id}/suppliers` | Habitual + alternativos de la misma familia, con puntaje y LT estimado | `suppliers.py` (HIPOTÉTICO) |
| `GET /api/plans` | Los 143 planes globales, con filtros `status`, `type`, `material_id`, `from`, `to` | Exportar lo que ya carga `load.py` |
| `GET /api/purchase-orders` | Las 411 OC globales, con filtros `status`, `supplier_id`, `material_id` | Ídem |

### En vivo (SIMULACIÓN, Fase 3; diseño ya anotado en `02_backend_preguntas.md`)

| Endpoint | Para qué |
|---|---|
| `GET /api/live/assets` | Salud, estado y componentes de cada equipo (salud inicial 100, rotulada SIMULACIÓN) |
| `POST /api/live/assets/{id}/damage` · `/repair` · `POST /api/live/reset` | Dañar desde el teléfono, reparar y volver al estado inicial |
| `GET /api/live/assets?since=&wait=` (consulta larga) | Empuja los cambios al frontend. **Implementado así y no con SSE**: SSE en Axum necesita un crate de `Stream` fuera de la lista permitida; la consulta larga con `tokio::sync::watch` responde en < 0,3 s |
| `GET /api/live/cascade?asset_id=` | Recorrido BFS sobre un grafo declarado a mano (HIPOTÉTICO) |
| `POST /api/devices/{id}/heartbeat` | Latido de la ESP32; un perro guardián marca la desconexión y para el equipo asociado |
| (derivado) | Un daño consume el repuesto, se recalcula la acción (no el modelo) y entra el fallback de proveedor |

---

## 6. Fases

### Fase 0: infraestructura del frontend (sin cambiar vistas)

**Entregables:**
- `src/api/client.js`: base `VITE_API_BASE` (por defecto `/api` con proxy), desempaqueta `{meta,data}`, maneja `{error}` y el 503.
- Proxy de Vite `/api` y `/health` → `:8000`.
- `src/api/hooks.js`: `useApi(path, params)` con caché en memoria y estados de carga y error. Otra opción es agregar `@tanstack/react-query`.
- `src/api/mapping.js` con las tablas 3.3 y 3.4.
- `src/api/adapters.js`: transforma las respuestas del backend en las formas que ya consumen las páginas (`machine`, `spare`, `order`). Así **se toca lo mínimo de cada página**.
- Componentes `<Metric>` (valor + chip de etiqueta + estado nulo), `<LabelChip>` y `<HypotheticalBand>`.
- Formateador `cop()`: `$ 1.234 M`.
- `DataProvider` de arranque (`/api/meta` + `/api/assets` + `/api/materials`), que sustituye los imports síncronos de `data.js`.

**Criterio de aceptación:** con el backend apagado se ve la pantalla 503; con el backend arriba, `meta.run_id` aparece en el pie.

### Fase 1: vistas de solo lectura con los endpoints que ya existen

**Orden de trabajo:**
1. Dashboards
2. Inventario
3. Ficha de material
4. Ficha de máquina (repuesto, mantenimiento, stock)
5. Planta con estado por riesgo de inventario
6. Búsqueda

**Criterio de aceptación:**
- Las cifras del dashboard coinciden con el guion: 4.440 M COP promedio, 4.715 M COP al cierre, P2 libera 315 M COP, fill rate A/B 88,9 % → 93,4 % / 92,0 %.
- No queda ningún número de `data.js` en pantalla.
- Se pueden retirar `forecast.js`, `DAILY`, `MONTHLY`, `INVENTORY` y `WORK_ORDERS`.

### Fase 2: endpoints batch nuevos

Assets, proveedores, planes y OC globales, con Planta, Registro y "proveedor alternativo" ya sobre datos reales.

**Criterio de aceptación:** `pytest` y `cargo test` en verde, `openapi.yaml` actualizado, y el Registro muestra los 143 planes y las 411 OC.

### Fase 3: capa en vivo

Salud y daño simulados, alarma real, cascada, ESP32 y recálculo de la acción de compra.

**Criterio de aceptación:**
- Al dañar ACT-007 desde el teléfono, la planta lo muestra en menos de 2 s.
- La ficha indica que MAT-007 se consume y si hay stock o cuánto tarda en llegar.
- Si se desconecta la ESP32, el equipo se para en unos 6 s.
- P0/P1/P2 y los KPIs no cambian.

### Fase 4: piezas del frontend de Farid

Las que se elijan después: proveedores IA, reporte de fallas con evidencias, sirena, bomba 3D detallada, entre otras.

---

## 7. Decisiones abiertas (para el usuario)

| # | Decisión | Recomendación |
|---|---|---|
| D1 | Cómo agrupar las "plantas" | Por clase de criticidad: A, B y C/D/E |
| D2 | Modelo 3D por tipo de equipo | La tabla 3.3, provisional hasta tener modelos propios |
| D3 | Qué mostrar como salud antes de la Fase 3 | «Riesgo de repuesto» (CALCULADO) y no un 100 % inventado; o saltar directo a la Fase 3 con salud simulada |
| D4 | Pérdida $/h | Retirar; si se quiere en la demo, tasa escrita por el usuario y rotulada HIPOTÉTICO |
| D5 | Escenario por defecto para `s`/`S` y la acción | P2 (el del guion), con un interruptor P1/P2 |
| D6 | Comentarios, checklist y asignados del Registro | Ocultar en la Fase 1; decidir con las piezas de Farid |
| D7 | Librería de datos | Hooks propios (sin dependencias nuevas) o `react-query` |

## 8. Riesgos (estado al 12 dic 2026)

- **Imports síncronos de `data.js`:** resuelto. `store.boot()` descarga todo antes de importar `App` (import diferido), así `data.js` sigue construyendo `MACHINES`/`SPARES` en el nivel del módulo con datos reales.
- **Diferencia de escala:** resuelto. Ejes con `axisCop` («4,8 mil M»), montos con `money()`, revisado en todas las gráficas por capturas.
- **Material sin pronóstico:** resuelto. `DemandChart` muestra «Datos insuficientes» sin pronóstico y «ceros observados, no faltantes» cuando toda la demanda es 0; los `null` nunca se pintan como 0.
- **Rendimiento 3D:** resuelto. El cajón y la bandeja ya no montan un canvas por máquina: usan **renders WebP sin fondo** del modelo de referencia (`public/thumbs/`, 32 archivos, ~160 KB) con una máscara por pieza para teñir en rojo/naranja la pieza afectada (`components/MachineThumb.jsx`). Queda un solo WebGL en la página. Se regeneran con `render-thumbs.html` (herramienta de desarrollo, `src/tools/renderThumbs.jsx`).

---

## 9. Estado implementado (12 dic 2026)

Fusionado en `main` (PR #1, rama `feat/proveedores-mapa-carga`). El backend correspondiente está en `main` del repo del backend (commit 585a2a1).

**Backend (backend-econova, sin publicar):** `analytics/suppliers.py` (perfil por PV-xx, puntuación, alternativos HIPOTÉTICO por familia), `analytics/assets.py` (74 equipos ACT-xxx con su material), rutas Rust `/api/assets`, `/api/suppliers`, `/api/materials/{id}/suppliers`, `/api/plans`, `/api/purchase-orders` + tests y openapi.

**Frontend (frontend-estuario):**
- Fase 0 completa: `src/api/` (cliente, caché, `useApi`, `store.boot()`), proxy Vite a `127.0.0.1:8000`, pantalla de arranque con errores 503/red.
- `src/data.js` es un adaptador: arma SPARES, MACHINES, SUPPLIERS_INFO, ORDERS, PLANS, etc. desde el backend. Se quitaron WORK_ORDERS, PEOPLE, DAILY, MONTHLY, forecast.js.
- Planta/Máquina: estado = riesgo de repuesto (no salud); solo la pieza del material se colorea; demás piezas «Sin telemetría»; paradas solo vía SIMULACIÓN local.
- Inventario: filtros inteligentes (Pedir ya, Riesgo A/B, Revisar OC, Exceso, Sin movimiento, Reposición lenta, Aprobación técnica), acepta `focus.filter` desde otras páginas.
- Registro: 143 planes + 411 OC reales, pasos y línea de tiempo por fechas, notas locales.
- Proveedores: datos reales PV-01…PV-12; ubicación «No disponible en los datos» con ciudad asignable como HIPOTÉTICO (localStorage, distancia línea recta × 1,3); pestaña de precios con OC reales vs catálogo y alternativos HIPOTÉTICO. Verificado: en el Excel cada material se compró siempre a un solo proveedor.
- Dashboards → «Resultados», 4 pestañas:
  - Resumen (piezas de Farid con datos reales): faltantes A/B reactivo (P0 sim) vs predictivo (P2) en matriz mensual (las horas de paro no existen en los datos), impacto en inventarios, tiempo de respuesta de proveedores (P50–P90), eficiencia del modelo (WAPE vs benchmarks; se dice que P2 selección queda 3 % peor que promedio 12 m en WAPE valorizado y LightGBM solo 16 % mejor).
  - Comparación: filas paralelas (dumbbell) de 4 escenarios por indicador con fórmula visible, (i) y detalle al pulsar; mes a mes con selector; frontera capital vs servicio.
  - Oportunidades y compras: tipos con enlace al inventario filtrado, mayores impactos, propuesta P2 por acción + CSV.
  - Modelo y validación: tabla WAPE/sesgo/pinball (global, clase, patrón), importancia de variables, sensibilidad, notas plegables (validación temporal, selección, sesgo y cuantiles, motor, supuestos).
  - Fichas explicativas en columna lateral tipo acordeón (`components/Fichas.jsx`), enlazables con `<FichaLink id>` desde cualquier (i). Definiciones de clases A–E tomadas de la hoja Guía del Excel.
- App: el hash de la URL se sincroniza también si se edita a mano (`hashchange`).

**Fase 3, capa en vivo (implementada):**
- Backend `src/live.rs` + `src/routes/live.rs`: estado en memoria (`LiveHub` = `RwLock<LiveState>` + `watch` de versión). Rutas `GET /api/live/assets?since=&wait=` (consulta larga ≤ 30 s), `POST /api/live/assets/{id}/damage|repair`, `POST /api/live/reset`, `GET /api/live/cascade?asset_id=`, `POST /api/devices/{id}/heartbeat`. Perro guardián cada 1 s en `main.rs`. CORS admite POST. Contrato en openapi (`LiveSnapshot`, `LiveAsset`, `CascadeGraph`…). 15 pruebas unitarias + 5 de integración nuevas; fmt/clippy/test en verde.
- Grafo HIPOTÉTICO: `analytics/live_graph.py` (26 aristas hard/soft con motivo) → `results/live/cascade.json` (lo escribe `run.py`). Hard = el de abajo se para; soft = pierde factor × (100 − salud del de arriba), un nivel.
- Repuesto: solo una parada por daño consume 1 unidad (una vez por parada); sin stock suma faltante y la ETA es el LT P50 del habitual, con alternativo más rápido de la familia (HIPOTÉTICO). La acción se recalcula con los s/S de P2 (posición ≤ s → pedir S − posición; stock > S → reducir). P0/P1/P2 y KPIs intactos.
- Frontend: `src/api/live.js` (consulta larga, `useLive`), `applyLive` en `data.js` (paradas, salud < 70 tiñe la pieza, < 50 entra en prioridad), paradas/reparaciones por POST (respaldo local si el backend no trae la capa), indicador «En vivo / n/m ESP32» en la cabecera, cascada en Máquina y en la ficha (`components/LiveCascade.jsx`), bloque «Repuesto en la simulación» (consumo, stock, acción recalculada, ETA, alternativo, OC abierta).
- Teléfono: `#/control` (`pages/Control.jsx`, ~7 KB, sin 3D): equipos por grupo, pieza, salud, «Parar por daño», «Reparar», dispositivos, eventos y reinicio. Vite con `host: true`: `http://<ip-del-pc>:5173/#/control`.
- ESP32: `notas/esp32_heartbeat/esp32_heartbeat.ino` (latido cada 2 s, botón BOOT = falla, LED = parada).
- Verificado: daño a ACT-007 → planta en **0,22 s**; MAT-007 3 → 2 UND, «Ya (de bodega)»; sin latido el equipo se para a los **~6,4 s** y vuelve 4 s después del siguiente latido; sin errores de consola.

**Modelos 3D (12 dic 2026):** ACT-014 (bomba) y ACT-012 (motor) usan modelos fieles adaptados de farid15berrio10-a11y/demo-de-fary (MIT); el resto de equipos se muestra como cajas de almacenamiento o paquetería elegidas al azar de forma estable por código (`src/three/ActModels.jsx`).

**Despliegue:** guía en `docs/DESPLIEGUE.md` (Render + Vercel + ESP32).

**Pendiente:** vista what-if (`/api/whatif`) y modelos fieles para más equipos.
