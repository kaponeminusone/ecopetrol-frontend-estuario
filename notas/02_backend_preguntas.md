# Backend RDOP: respuestas a las preguntas de diseño

> Solo backend (`backend-econova`). Cifras de proveedores calculadas del Excel el 12/12/2026 (datos 100 % sintéticos).
> Regla del proyecto: cada cifra lleva etiqueta (OBSERVADO, CALCULADO, PREDICCIÓN, SIMULACIÓN o HIPOTÉTICO). Todo lo "en vivo" que se propone abajo va como SIMULACIÓN o HIPOTÉTICO y **no toca P0/P1/P2**.

## Punto de partida: qué es hoy el backend

- `analytics/` (Python, batch de ~2 min) lee el Excel y escribe `results/*.json`.
- `backend/` (Rust Axum) **solo sirve esos JSON por GET**. No tiene estado mutable, rutas POST ni base de datos.
- Por eso todo lo que sea "en vivo" (dañar máquina, ESP32, cascada) necesita **una capa nueva con estado en memoria** en el backend.
  Es viable con los crates ya permitidos: `tokio::sync::RwLock` para el estado y `axum::response::sse` para empujar cambios al navegador.

---

## 1. Proveedores y tiempo de reposición

### Qué SÍ hay en el Excel

| Dato | Dónde | Hallazgo |
|---|---|---|
| Proveedor habitual | `Catalogo.id_proveedor` | 12 proveedores, `PV-01` a `PV-12` |
| Proveedor por OC | `Compras.id_proveedor` | 411 OC: 385 recibidas y 26 abiertas |
| Lead time real | `Compras.lead_real_dias` y fechas emisión/prometida/recepción | P50 por proveedor: de 31 días (PV-09) a 138 días (PV-10) |
| Retraso frente a la fecha prometida | `fecha_recepcion − fecha_prometida` | Mediana por proveedor: de 3 días (PV-09) a 17 días (PV-10) |
| Plazo nominal | `Catalogo.tiempo_entrega_dias` | Respaldo cuando un material tiene menos de 3 OC recibidas |

**Hallazgo clave:** cada material se compró **siempre** a su proveedor habitual. El 100 % de las OC coincide con el catálogo y 0 de 86 materiales tienen más de un proveedor.

### Qué NO hay

- Disponibilidad de stock del proveedor: no se puede saber si "tiene o no tiene el material".
- Proveedores alternativos por material.
- Precio alternativo, calificación, distancia y certificación (estos campos del frontend de Farid son inventados).

### Cómo entra hoy el lead time al algoritmo

`policies.empirical_lead_times` toma el P50/P90 **por material**. Como cada material tiene un solo proveedor, equivale al lead time del par proveedor-material. Se usa en cuatro sitios:

1. **P1/P2:** demanda durante el lead time por bootstrap con los lead times reales → stock de seguridad → `s` y `S`.
2. **Simulador:** las compras nuevas llegan a los P50 días.
3. **Recomendaciones D/E:** `order_by = fecha del plan − LT P90`.
4. **What-if:** "el proveedor se retrasa X días" (0, 15, 30, 60 o 90).

### Propuesta: cambio automático de proveedor

**Paso 1 · `analytics/suppliers.py` (CALCULADO)**

Genera la ficha de cada proveedor a partir de `Compras`:
- número de OC
- LT P50/P90
- % a tiempo (recepción ≤ fecha prometida)
- retraso mediano
- familias que surte
- materiales que surte

Salida: `results/suppliers.json`, servida en `GET /api/suppliers`.

**Paso 2 · Candidatos alternativos por material (HIPOTÉTICO)**

Son los proveedores que **ya surtieron la misma familia** en `Compras`; es la regla que el `plan.md` §3.2 ya deja escrita. Proveedores distintos por familia:

| Familia | Proveedores |
|---|---|
| Mecánico | 12 |
| Eléctrico | 8 |
| Instrumentación | 8 |
| Consumibles | 7 |
| Válvulas | 6 |

El LT estimado de un alternativo es su LT P50 en esa familia. Se servirá en `GET /api/materials/{id}/suppliers`.

**Paso 3 · Disponibilidad simulada y fallback**

En la demo, un interruptor marca "PV-05 sin stock de MAT-007". A partir de ahí el algoritmo:

1. Toma la acción de `recommendations`. La cantidad sale de ahí:
   - ABC: `qty = S − posición`
   - D/E: `qty = planes − posición`
2. Si el habitual no tiene el material, ordena los candidatos con este puntaje:
   `score = w1·(1 − LT/LTmax) + w2·%a_tiempo + w3·(1 − retraso/max)`
3. Recalcula con el LT del alternativo:
   - llegada estimada = hoy + LT_alt
   - cantidad extra por el mayor plazo ≈ `d̂ · (LT_alt − LT_hab) / 30,4`, donde `d̂` es la demanda mensual pronosticada (`forecast_monthly`)
   - riesgo = P(demanda en LT_alt > posición), con la misma distribución que ya usa `opportunities.py`
4. Si **ningún** candidato llega antes de que la posición se agote, marca "compra urgente / riesgo de ruptura".

**En producción** la disponibilidad se consultaría al ERP/SAP (info records y source list) o a la API del proveedor. El algoritmo no cambia: solo cambia la fuente de "tiene o no tiene".

### Cómo consultar la cantidad necesaria hoy

```
GET /api/recommendations?scenario=P2&action=order&class=A
```

Por ítem devuelve: `s`, `S`, `position` (stock físico + OC abiertas), `suggested_qty`, `order_by`, `value_cop` y `reference_rule` (PP/SM vigentes).

`GET /api/materials/{id}` añade `lead_time.p50_days/p90_days/source` y `catalog.supplier_id`.

`GET /api/materials/{id}/purchase-orders` añade las OC con su proveedor y su lead time real.

---

## 2. "Dañar" una máquina desde el teléfono (SIMULACIÓN)

**Base real:** `Catalogo.id_equipo`. Hay 74 equipos `ACT-xxx` y cada uno tiene exactamente un material `MAT-xxx` con el mismo número; los 26 materiales sin equipo son de clase C. Así, "dañar ACT-007 (Bomba)" se traduce en "se necesita MAT-007 (Rodamiento especial, clase A, proveedor PV-05)".

**Diseño:**

1. **`analytics/` exporta `results/assets.json`** con estos campos por equipo:
   - equipo, tipo y material
   - clase y criticidad
   - proveedor y LT P50/P90
   - stock y posición al cierre
   - `s` y `S` de P2

   Es CALCULADO y no toca los modelos.

2. **Rust crea un estado en memoria** (`Arc<RwLock<LiveState>>`) con, por equipo:
   - `health`: 0–100, empieza en 100
   - `status`: `running | degraded | stopped`
   - `components[]`: opcional; la lista de piezas sería de demo, porque el Excel no trae despiece
   - `events[]`

3. **Rutas nuevas:**

   | Ruta | Para qué |
   |---|---|
   | `GET /api/live/assets` | Leer el estado de todos los equipos |
   | `POST /api/live/assets/{id}/damage` | Aplicar un daño. Cuerpo: `{component?, health?, delta?, stop?: bool}` |
   | `POST /api/live/assets/{id}/repair` | Reparar el equipo |
   | `POST /api/live/reset` | Volver al estado inicial |
   | `GET /api/live/assets?since=&wait=` | Consulta larga en lugar de SSE (SSE pide un crate de `Stream` fuera de la lista permitida) |

4. **Efecto de un daño** (rotulado SIMULACIÓN):

   **4.1 · Consumo del repuesto.** Un equipo parado consume 1 unidad del material:
   - se resta de la posición
   - si queda `≤ s`, la recomendación cambia a `order` urgente
   - se dispara el fallback de proveedor (§1)

   **4.2 · Material sin stock.** Se muestra cuánto tarda en llegar (LT P50 del habitual o del alternativo).

   **4.3 · Alerta.** `health < 50` dispara la alerta crítica que ya existe en el frontend de Farid (umbral idéntico).

5. **Teléfono:** una ruta móvil `/control` en el frontend con:
   - lista de equipos
   - deslizador de salud
   - botón "Parar por daño"
   - botón "Reparar"

---

## 3. ESP32 conectada por el hotspot del teléfono (implementado; sketch en `esp32_heartbeat/`)

**Recomendado para la demo: latido por HTTP con perro guardián en el servidor.**

**Del lado de la ESP32:**
- Cada 2 s envía `POST /api/devices/{device_id}/heartbeat` con `{asset_id, rssi, uptime, health?}`.
- Las conexiones son solo salientes, así que funciona detrás del NAT del teléfono.

**Del lado del backend:**
- Una tarea de Tokio revisa cada segundo los dispositivos.
- Si `ahora − último_latido > 6 s` (3 latidos perdidos), marca `device: offline` y pone el equipo asociado en `stopped`, con la causa "pérdida de comunicación".
- El cambio llega al frontend por la consulta larga (`/api/live/assets?since=`).
- Al volver el latido pasa a `recovering` y después a `running`.

**Extras opcionales en la ESP32:**
- un botón físico para "falla"
- un potenciómetro para la salud o la vibración
- el LED rojo encendido cuando está parada

**Requisitos de red:**
- Lo más simple: la laptop con el backend en el mismo hotspot; la ESP32 apunta a `http://<ip-de-la-laptop>:8000` (abrir el puerto 8000 en el firewall de Windows). Solo si la laptop no está en esa red hace falta URL pública:
- Opción A: servidor/VPS con HTTPS. La ESP32 usa `WiFiClientSecure` (para la demo basta con `setInsecure()`).
- Opción B: backend en la laptop expuesto con un túnel (cloudflared o ngrok).
- La latencia de detección es igual al timeout (unos 6 s). El hotspot puede dormir la Wi-Fi: hay que reconectar en `loop()`.

**Alternativas:**
- **WebSocket persistente:** detecta el cierre al instante, pero si la conexión se corta sin cerrarse, igual depende de un ping/timeout.
- **MQTT con Last Will (LWT):** es el estándar industrial para detectar desconexiones, pero exige un broker (Mosquitto) y un crate fuera de la lista permitida. Queda para producción.

**Simulación de desconexión:** desenchufar la ESP32 o apagar el hotspot.

---

## 4. Cascada (solo demostración)

- El Excel **no** trae relaciones entre equipos, así que el grafo se declara a mano en `analytics/live_graph.py` (lo escribe el pipeline en `results/live/cascade.json`), rotulado HIPOTÉTICO, usando los 74 `ACT-xxx`.
  Ejemplo: Bomba ACT-007 → Intercambiador ACT-021 → Compresor ACT-005.
- Cada arista lleva `type: hard | soft`:
  - `hard`: el equipo aguas abajo se para.
  - `soft`: la salud aguas abajo baja según un `factor`.
- **Algoritmo:** recorrido BFS desde el equipo parado o degradado. Calcula equipos afectados, profundidad y materiales en riesgo (cada `ACT` lleva a su `MAT`, con su stock y su LT).
- **Ruta:** `GET /api/live/cascade?asset_id=ACT-007`. El estado de cada nodo se recalcula en cada cambio y llega por la consulta larga.
- **No modifica** P0/P1/P2, los KPIs ni las recomendaciones del batch. Tampoco calcula lucro cesante: no hay costo de parada. Si se quiere, se pide un `$/h` como parámetro HIPOTÉTICO del usuario.
- **Frontend:** el SVG de cascada de `despiece.tsx` ya existe; basta alimentarlo con los nodos calculados.

---

## 5. Sugerencia de compras: cómo funciona hoy

**Dónde se calcula:** `analytics/recommend.py`, en batch, con fecha de referencia **01/12/2026** y todos los datos hasta el 30/11/2026. Lleva la etiqueta PREDICCIÓN.

**Acción por material** (se evalúa en este orden):

| Acción | Regla |
|---|---|
| `review_open_order` | Hay OC abiertas y la posición supera `S` incluso sin ellas → aplazar o cancelar |
| `reduce` | Stock físico > `S` → no reponer, reubicar o liquidar |
| `order` (ABC) | `posición ≤ s` → pedir `S − posición`, con `order_by` = hoy |
| `order` (D/E) | Los planes de mantenimiento o parada abiertos no están cubiertos → pedir la diferencia, con `order_by` = fecha del primer plan sin cubrir − LT P90 (avisa si ya llegaría tarde) |
| `none` | No hay que actuar. Calcula cuándo se llegaría a `s`: `(posición − s) / d̂` meses |
| `insufficient_data` | Los 10 materiales nuevos, con la regla del catálogo como referencia |

**Cómo lo afecta el modelo:**
- **P1:** `s` y `S` salen del pronóstico estadístico (benchmarks, Croston, SBA, TSB) más la demanda en el LT por bootstrap con lead times reales. Nivel de servicio A/B: 99 %.
- **P2:** usa LightGBM (`forecast_monthly`) con cuantiles. Nivel A/B: 97 %, elegido en la validación interna.
- El pronóstico `d̂` cambia `order_by` en los casos `none`.
- Si P1 o P2 bajan `s` o `S` por debajo de la regla vigente (hoja `Parametros`) en un material A/B, se marca `requires_technical_approval`.
- Resultado P2 al 01/12/2026: pedir 31 materiales (1.708 M COP), revisar 14 OC (1.029 M) y reducir 28 (1.956 M). Hay 17 materiales que requieren aprobación técnica.

**Cómo se visualiza:**
- **Backend:** `GET /api/recommendations?scenario=P1|P2&action=&class=` (paginado) y `GET /api/recommendations/export` (CSV).
- **Frontend de Farid:** **solo muestra los 3 totales escritos a mano** en `Analysis.tsx:29`. No hay tabla por material.
- El repo del backend **no trae** código de frontend: `frontend/` solo tiene el Dockerfile y nginx.

**Limitaciones:**
- Es estática: no reacciona a eventos.
- No tiene en cuenta el proveedor más allá de su lead time.
- No trata la disponibilidad del proveedor.

**Propuesta:**
- Una capa en vivo en Rust que recalcule solo la acción (no el modelo) cuando la posición cambia por un daño, usando `s`/`S` del batch.
- Una tabla por material en el frontend, con columnas de proveedor y LT y el botón "cambiar proveedor".
