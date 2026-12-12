# Frontend de Farid (PetroTwin) ↔ Backend RDOP: mapa de funcionalidades

> Registro vivo. Se amplía a medida que se decide qué funcionalidad se extrae al nuevo proyecto.
> FE = `frontend-farid/src` · BE = `backend-econova`

## Hechos base

- **El FE no llama a ninguna API.** Hoy toma los datos de tres fuentes:
  1. Mocks inventados: `lib/data.ts`, `lib/pump3d-data.ts` y `lib/dashboard.ts`.
  2. Snapshot estático `lib/rdop-data.json` (corrida `20261211-220123-0a91f12`), leído por `lib/rdop.ts`.
  3. Cifras escritas a mano en `components/rdop/Analysis.tsx`.
- **El BE es de solo lectura.** Solo tiene rutas GET, sirve `results/` (JSON precalculado por `analytics/`) y no tiene base de datos.
  Cualquier cosa "en vivo" (dañar máquina, ESP32, cascada) requiere rutas nuevas con estado.
- **Identificadores:**
  - Parte PetroTwin: SKUs inventados (`MTR-EXP-450`, `SEL-682-C`, `RDM-SKF-6316`, …) y máquinas m1, m6, m7, m8 y m9.
  - Módulo `/rdop`: códigos reales del reto, de `MAT-001` a `MAT-100`.
  - Hoy no hay mapeo entre ambos.
- **Puente natural del Excel:** `Catalogo.id_equipo`. Hay 74 equipos `ACT-001…ACT-100` y cada uno tiene **exactamente 1 material**, con el mismo número (`ACT-007` ↔ `MAT-007`, Bomba ↔ Rodamiento especial). Los 26 materiales restantes, todos de clase C, no tienen equipo.
  Tipos de equipo: Válvula de control 18, Sistema de protección 12, Instrumento de presión 11, Ventilador 10, Motor eléctrico 7, Bomba 7, Intercambiador 5, Compresor 4.

## Tabla resumen

| Ruta / componente FE | Qué hace | Fuente hoy | Endpoint BE equivalente |
|---|---|---|---|
| `/` index.tsx | KPIs de flota y lista de equipos que requieren atención | data.ts | Sin equivalente. "Repuestos bajo mínimo" ≈ `/api/opportunities?type=stockout_risk_ab` o `/api/recommendations?action=order` |
| `/planta` | Plantas, esquema 2D, telemetría y carrusel de flota | data.ts | **Sin equivalente** |
| `/despiece` | Bomba 3D, despiece, cascada SVG, ficha, predicción, pérdida $/h y reportes de falla | data.ts, pump3d-*, localStorage | **Sin equivalente**. El consumo mensual podría venir de `/api/materials/{id}/series` |
| `/inventario` | Tabla de repuestos y "Cotizar vía IA" | data.ts | Parcial: `/api/materials`, `/api/materials/{id}` (catálogo, `supplier_id`, `equipment_id`) |
| `/mantenimiento` | Tickets estilo GitHub | data.ts + useState | Sin equivalente. Lo más cercano: `/api/materials/{id}/plans` |
| `/dashboard` | Producción, radiales, capital por categoría y ETA de proveedores | data.ts, dashboard.ts y rdop.ts | Capital por familia ≈ `/api/materials` agrupado. ETA ≈ `lead_time_days` de las OC |
| `/rdop` (+ components/rdop/*) | Comparación P0/P1/P2, materiales, oportunidades y validación | rdop-data.json + constantes | `/api/policies/compare`, `/api/materials` (+ `/series`), `/api/opportunities`, `/api/recommendations`, `/api/validation/*`, `/api/whatif` |
| `app/ProviderDrawer` | Top 3 proveedores o talleres | data.ts `suppliers` + `rankSuppliers` | **Sin equivalente** (ver abajo) |
| `app/CriticalMachineAlert` + `lib/alert-sound.ts` | Banner, toast y sirena WebAudio cuando `health<50` | data.ts | Sin equivalente |
| `app/FaultReportModals` | Crear, listar y avanzar reportes de falla con evidencias | localStorage `bs2950-reportes-v1` | Sin equivalente (no hay POST) |
| `dashboard/InventoryImpact` | Variación de P1/P2 frente a P0 simulada | rdop.ts | `/api/dashboard` o `/api/policies/compare` |

## Funcionalidades marcadas para extraer

### 1. Proveedores ("Conexión IA Proveedores & Talleres")

**Modelo en el FE.** `Supplier {id, name, kind, etaHours, cost, rating, distanceKm, certified}` en `lib/data.ts:25`, con 6 registros inventados.

**Ranking** (`rankSuppliers`, `data.ts:122-127`):

`score = 0.35·(1−eta/max) + 0.25·(1−cost/max) + 0.25·rating/5 + 0.15·(1−dist/max)` → top 3.

**Estado y apertura:**
- El estado vive en `lib/store.tsx`: `openProviders(context)`.
- El contexto es solo un texto: no filtra el ranking.
- Se abre desde AppShell, inventario, mantenimiento, despiece y PumpDetailPanel.
- "Enviar cotización" solo muestra un toast.

**Relación con repuestos:**
- En el FE no hay ninguna FK: `InventoryItem.supplier` es texto libre.
- En el BE están `catalog.supplier_id`, `lead_time.{p50_days,p90_days,n_orders,source}` y `PurchaseOrder.{supplier_id, lead_time_days, promised_on, received_on, unit_price_cop}`.
- **El Excel no trae** calificación, distancia, certificación ni disponibilidad de stock del proveedor.

### 2. Reporte de fallas / alerta crítica

**Reportes de falla:**
- Flujo de estados: `Recibido → En revisión → En atención → Cerrado` (`pump3d-data.ts:314-403`, `FaultReportModals.tsx`).
- Hoy **no baja ninguna salud ni detiene nada**: `health` es constante en los mocks.
- La escena 3D tiene `on` y `faultLevel` internos (`pump3d-scene.ts:942-953`, `updateCondition` L1104-1121), pero ninguna UI los expone. Si se pone `on=false`, las RPM caen a 0 con τ=0.75 s y la vibración cae a casi 0.

**Alerta crítica:**
- Se dispara con `health < 50`.
- Una vez por máquina lanza un toast y la sirena, que se repite en bucle hasta silenciarla.
- Ofrece el botón "Ir a Despiece".

### 3. Cascada

- Tipos `CascadeNode {id,label,kind,health,x,y}` y `CascadeEdge {from,to,critical}` (`data.ts:5-6,36-51`).
- Siempre son 5 nodos fijos. **No hay algoritmo de propagación**: se usa un flag `crit` estático.
- Render SVG en `despiece.tsx:279-379`.
- Pérdida $/h: `LossCounter`, con `lossPerHour·6.5 + lossPerHour/3600·segundos`.

### 4. Health / telemetría

- Umbrales de `healthOf`: ≥75 ok, ≥50 warn, <50 crit.
- Telemetría de `/planta`: `tele()`, con valores fijos.
- Telemetría 3D: `PumpConditionSnapshot {vib,tempBearing,tempMotor}` cada 0,12 s, mediante `useSyncExternalStore`.
- BE: el módulo `health_score` está en `pending_data` (`/api/meta`).

### 5. RDOP estático → API

**Mapeo de campos:**

| Campo del JSON del FE | Campo del BE |
|---|---|
| `policies[esc].average` | `ScenarioKpis.capital_avg` (÷1e6) |
| `closing` | `capital_end` |
| `releasedAverage` / `releasedClosing` | `capital_released_avg` / `capital_released_end` |
| `excess` | `excess_value` |
| `service` | `fill_rate_value` |
| `serviceAB` | `fill_rate_ab` |
| `stockoutsAB` | `stockouts_ab` |
| `series.*` | `MaterialSeries.observed[]` |

**Endpoints que el FE no usa todavía:**
- `/api/policies/frontier`
- `/api/materials/{id}/purchase-orders`
- `/api/materials/{id}/plans`
- `/api/opportunities/{id}`
- `/api/data/audit`
- `/api/recommendations/export`
- **La lista por material de `/api/recommendations`**: el FE solo muestra los totales 31/14/28, escritos a mano.

### 6. `docs/schema.sql` (FE, Postgres para Lovable; sin aplicar)

**Tablas:** plantas, maquinas, componentes_despiece, nodos_cascada (árbol por `padre_id`), inventario_repuestos, repuesto_maquina, tickets_mantenimiento, eventos_ticket, proveedores_ia y metricas_financieras.

**Faltan:** telemetría, aristas de cascada, reportes de falla y FK de proveedor.
