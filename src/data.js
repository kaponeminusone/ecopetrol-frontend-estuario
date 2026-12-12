// Adaptador de datos: transforma las respuestas del backend RDOP (cargadas en api/store.js
// antes de montar la app) en las formas que consumen las páginas. Ningún número se inventa aquí:
// lo que el Excel no trae se marca como no disponible (null) y la interfaz lo dice.
import { BOOT } from './api/store';
import { MACHINE_TYPES } from './three/types';

if (!BOOT.ready) throw new Error('data.js se importó antes de cargar la API');

/* ---------------- Corrida y fechas ---------------- */
export const META = BOOT.meta;
export const RUN = META.manifest.run_id;
export const AS_OF = META.manifest.periods?.recommendation_as_of ?? BOOT.recP2.as_of;   // 2026-12-01
export const DATA_END = BOOT.dashboard.period.end;                                      // 2026-11
export const TEST_PERIOD = BOOT.dashboard.period;                                       // dic 2025 → nov 2026
export const SCENARIO_NAMES = Object.fromEntries(META.scenarios.map((s) => [s.id, s.name]));
export const LABEL_INFO = Object.fromEntries(META.labels.map((l) => [l.id, l.description]));
export const PENDING_MODULES = META.modules.filter((m) => m.status !== 'available');

// Hora real (reloj de la cabecera y capa de simulación); las cifras del análisis tienen fecha de corte
export const NOW = (() => { const d = new Date(); d.setSeconds(0, 0); return d; })();

// Turnos de 8 h: A 06–14, B 14–22, C 22–06
export function shiftOf(d) {
  const h = d.getHours();
  const name = h >= 6 && h < 14 ? 'A' : h >= 14 && h < 22 ? 'B' : 'C';
  const start = new Date(d);
  start.setMinutes(0, 0, 0);
  start.setHours(name === 'A' ? 6 : name === 'B' ? 14 : 22);
  if (name === 'C' && h < 6) start.setDate(start.getDate() - 1);
  return { name, start };
}

/* ---------------- Modelos 3D (provisionales) y sus piezas ---------------- */
export { MACHINE_TYPES };

// Tipo de equipo del Excel → modelo 3D de referencia y pieza por defecto (notas/03, tabla 3.3).
// Es visual: aún no hay modelos propios para cada tipo.
export const EQUIPMENT_MODEL = {
  Bomba: { type: 'pump', part: 'bearing' },
  'Motor eléctrico': { type: 'pump', part: 'motor' },
  Compresor: { type: 'pump', part: 'impeller' },
  Ventilador: { type: 'pump', part: 'motor' },
  Intercambiador: { type: 'shell', part: 'bundle' },
  'Válvula de control': { type: 'tank', part: 'nozzles' },
  'Instrumento de presión': { type: 'plate', part: 'ports' },
  'Sistema de protección': { type: 'cabinet', part: 'breakers' },
};
// Materiales sin equipo: modelo de referencia por familia, solo para la vista previa
const FAMILY_MODEL = { Mecánico: 'pump', Eléctrico: 'cabinet', Instrumentación: 'plate', Válvulas: 'tank', Consumibles: 'shell' };

// Descripción del material → pieza de cada modelo (notas/03, tabla 3.4)
const PART_RULES = [
  [/rodamiento/i, { pump: 'bearing', cabinet: 'fans' }],
  [/sello|junta|juntas de parada/i, { pump: 'seal', shell: 'channel', tank: 'manway', plate: 'pack', cabinet: 'door' }],
  [/cartucho|reparación mayor/i, { pump: 'impeller', shell: 'bundle', tank: 'shell', plate: 'pack', cabinet: 'drive' }],
  [/acoplamiento/i, { pump: 'coupling' }],
  [/variador/i, { pump: 'motor', cabinet: 'drive' }],
  [/fusible|conexión|protección/i, { pump: 'motor', cabinet: 'breakers' }],
  [/válvula|actuador/i, { pump: 'casing', shell: 'cover', tank: 'nozzles', plate: 'ports' }],
  [/detector|transmisor|calibración/i, { tank: 'nozzles', plate: 'ports', cabinet: 'breakers' }],
  [/filtrante|empaques|perno|preventivo|programado|intercambiador/i, { pump: 'base', shell: 'saddles', tank: 'saddles', plate: 'bars', cabinet: 'enclosure' }],
];
export function partFor(description, type, fallback) {
  for (const [re, map] of PART_RULES) if (re.test(description) && map[type]) return map[type];
  return fallback ?? MACHINE_TYPES[type].parts[0].id;
}

/* ---------------- Estado: riesgo de repuesto (CALCULADO) ----------------
   Sin telemetría no hay salud real. El estado de un equipo es el riesgo de su repuesto:
   - crit: riesgo de ruptura A/B (oportunidad stockout_risk_ab)
   - warn: la recomendación P2 dice pedir, o revisar una OC abierta
   - watch: exceso, sin movimiento u OC innecesaria
   - good: sin acción
   - none: sin datos suficientes (material nuevo o sin recomendación) */
export const RISK = {
  crit: { key: 'crit', label: 'Riesgo de ruptura', rank: 0 },
  warn: { key: 'warn', label: 'Pedir repuesto', rank: 1 },
  watch: { key: 'watch', label: 'Revisar stock', rank: 2 },
  good: { key: 'good', label: 'Repuesto cubierto', rank: 3 },
  none: { key: 'none', label: 'Sin datos', rank: 4 },
};
export const ACTION_TXT = { order: 'Pedir', review_open_order: 'Revisar OC abierta', reduce: 'Reducir', none: 'Sin acción' };
export const OPP_TXT = {
  excess: 'Exceso de stock',
  no_movement: 'Sin movimiento',
  unnecessary_open_order: 'OC innecesaria',
  stockout_risk_ab: 'Riesgo de ruptura A/B',
};

function riskOf(rec, opps) {
  const types = new Set(opps.map((o) => o.type));
  if (types.has('stockout_risk_ab')) return { ...RISK.crit, reason: 'La demanda en el lead time puede superar la posición (> 5 %)' };
  if (!rec || rec.status !== 'ok') return { ...RISK.none, reason: 'Sin historial suficiente para recomendar' };
  if (rec.action === 'order') return { ...RISK.warn, reason: rec.note ?? 'La posición está en o bajo el punto de pedido' };
  if (rec.action === 'review_open_order') return { ...RISK.warn, reason: rec.note ?? 'Revisar la OC abierta' };
  if (rec.action === 'reduce' || types.size) return { ...RISK.watch, reason: rec.note ?? [...types].map((t) => OPP_TXT[t]).join(', ') };
  return { ...RISK.good, reason: 'La posición cubre el punto de pedido' };
}

// Prioridad: equipo parado (simulación) o con riesgo de ruptura
// Capa en vivo: salud bajo el umbral de alerta (50 por defecto, lo fija el backend) también es prioridad
export const liveAlert = (m) => m.live != null && m.live.status !== 'stopped' && m.live.health < (m.liveAlertBelow ?? 50);
export const isPriority = (m) => !!m.downSince || liveAlert(m) || m.risk.key === 'crit';
export const priorityScore = (m) => (m.downSince ? 0 : liveAlert(m) ? 5 : 10) + m.risk.rank;

// Escala de salud 0–100 (solo para la capa de simulación y medidores de puntuación)
export function healthState(h) {
  if (h == null) return { key: 'none', label: 'Sin telemetría' };
  if (h >= 80) return { key: 'good', label: 'Operativo' };
  if (h >= 60) return { key: 'watch', label: 'Vigilancia' };
  if (h >= 40) return { key: 'warn', label: 'Alerta' };
  return { key: 'crit', label: 'Crítico' };
}

/* ---------------- Registros (Compras y Planes) ---------------- */
export const ORDERS = BOOT.orders.items;
export const PLANS = BOOT.plans.items;
const byMaterial = (items) => items.reduce((acc, x) => ((acc[x.material_id] ??= []).push(x), acc), {});
const ORDERS_BY_MAT = byMaterial(ORDERS);
const PLANS_BY_MAT = byMaterial(PLANS);

/* ---------------- Oportunidades y recomendaciones ---------------- */
export const OPPORTUNITIES = BOOT.opportunities.items;
export const OPP_TOTALS = BOOT.opportunities.totals;
const OPPS_BY_MAT = byMaterial(OPPORTUNITIES);
export const RECS = { P1: BOOT.recP1.items, P2: BOOT.recP2.items };
const REC_P2 = Object.fromEntries(RECS.P2.map((r) => [r.material_id, r]));
const REC_P1 = Object.fromEntries(RECS.P1.map((r) => [r.material_id, r]));
export const DASHBOARD = BOOT.dashboard;

/* ---------------- Proveedores (CALCULADO de la hoja Compras) ---------------- */
export const SUPPLIER_WEIGHTS = BOOT.suppliers.score_weights;
export const SUPPLIER_SCORE_DEF = BOOT.suppliers.score_definition;
export const SCORE_WEIGHTS = [
  { id: 'lead_time', label: 'Plazo', w: SUPPLIER_WEIGHTS.lead_time },
  { id: 'on_time', label: 'Cumplimiento', w: SUPPLIER_WEIGHTS.on_time },
  { id: 'delay', label: 'Retraso', w: SUPPLIER_WEIGHTS.delay },
  { id: 'price', label: 'Precio', w: SUPPLIER_WEIGHTS.price },
];
export const SUPPLIERS_INFO = BOOT.suppliers.items.map((p) => ({
  id: p.supplier_id,
  name: p.supplier_id,
  orders: p.orders,
  ordersReceived: p.orders_received,
  ordersOpen: p.orders_open,
  firstOrder: p.first_order_on,
  lastOrder: p.last_order_on,
  nextPromised: p.next_promised_on,
  leadP50: p.lead_time_p50.value,
  leadP90: p.lead_time_p90.value,
  onTime: p.on_time_rate.value,
  delay: p.delay_p50.value,
  priceVs: p.price_vs_reference.value,
  spend: p.spend_cop.value,
  score: p.score.value,
  parts: p.score_parts,
  rank: p.rank,
  materials: p.materials,
  families: p.families,
  byFamily: p.by_family,
  location: p.location,
  raw: p,
}));
export const findSupplier = (id) => SUPPLIERS_INFO.find((s) => s.id === id);
export const supplierId = (id) => id;

export function scoreState(v) {
  if (v == null) return { key: 'none', label: 'Sin datos' };
  if (v >= 60) return { key: 'good', label: 'Preferente' };
  if (v >= 45) return { key: 'watch', label: 'Aprobado' };
  if (v >= 30) return { key: 'warn', label: 'En observación' };
  return { key: 'crit', label: 'Crítico' };
}

/* ---------------- Materiales (Inventario) ---------------- */
export const SPARES = BOOT.materials.items.map((m) => {
  const model = m.equipment_type ? EQUIPMENT_MODEL[m.equipment_type] : null;
  const type = model?.type ?? FAMILY_MODEL[m.family] ?? 'pump';
  const rec = REC_P2[m.material_id] ?? null;
  const opps = OPPS_BY_MAT[m.material_id] ?? [];
  return {
    code: m.material_id,
    name: m.description,
    family: m.family,
    unit: m.unit,
    cls: m.class,
    pattern: m.pattern,
    codeType: m.code_type,
    dataStatus: m.data_status,
    equipmentId: m.equipment_id,
    equipmentType: m.equipment_type,
    type,
    modelIsReference: !model,
    part: partFor(m.description, type, model?.part),
    supplier: m.supplier_id,
    qty: m.stock_last,
    capital: m.capital_last,
    cost: m.unit_cost_cop,
    lead: m.lead_time_p50_days,
    leadP90: m.lead_time_p90_days,
    leadSource: m.lead_time_source,
    critical: !!(m.critical_operational || m.critical_process),
    criticalOperational: !!m.critical_operational,
    criticalProcess: !!m.critical_process,
    rec,
    recP1: REC_P1[m.material_id] ?? null,
    s: rec?.s ?? null,
    S: rec?.S ?? null,
    min: rec?.s ?? null,
    position: rec?.position ?? null,
    action: rec?.status === 'ok' ? rec.action : null,
    suggested: rec?.suggested_qty ?? null,
    orderBy: rec?.order_by ?? null,
    value: rec?.value_cop ?? null,
    approval: !!rec?.requires_technical_approval,
    opps,
    risk: riskOf(rec, opps),
    compatibles: m.equipment_id ? [m.equipment_id] : [],
    orders: ORDERS_BY_MAT[m.material_id] ?? [],
    plans: PLANS_BY_MAT[m.material_id] ?? [],
  };
});
export const findSpare = (code) => SPARES.find((s) => s.code === code);

/* ---------------- Plantas = grupos por clase (decisión D1) ---------------- */
// site: unidad de la refinería donde se dibuja el grupo en el mapa (referencia visual)
export const PLANTS = [
  { id: 'A', name: 'Clase A', city: 'Disponibilidad operativa', classes: ['A'], site: 'servindustriales' },
  { id: 'B', name: 'Clase B', city: 'Seguridad de procesos', classes: ['B'], site: 'tanques' },
  { id: 'C', name: 'Clases C, D y E', city: 'Mantenimiento y paradas', classes: ['C', 'D', 'E'], site: 'trataguas' },
];
const plantOf = (cls) => PLANTS.find((p) => p.classes.includes(cls))?.id ?? 'C';

/* ---------------- Mapa de la refinería ----------------
   Unidades del mapa interactivo de la Refinería de Cartagena, con el centro de
   cada zona en % de la imagen (public/refineria/mapa-*.webp, 2501×1668 original). */
export const REFINERY_UNITS = [
  { id: 'crudo', name: 'Unidad de Destilación de Crudo', x: 57.5, y: 48.5 },
  { id: 'coque', name: 'Unidad de Coquización Retardada', x: 49.5, y: 43 },
  { id: 'cor', name: 'Centro de Optimización Remota (COR)', x: 26, y: 63 },
  { id: 'craqueo', name: 'Unidad de Craqueo Catalítico', x: 25, y: 30 },
  { id: 'hidrocraqueo', name: 'Unidad de Hidrocraqueo', x: 63.5, y: 53.5 },
  { id: 'hidrotratamiento', name: 'Unidades Hidrotratadoras de Diésel', x: 56.3, y: 64.5 },
  { id: 'servindustriales', name: 'Unidad de Generación de Energía y Vapor', x: 58.3, y: 86.5 },
  { id: 'trataguas', name: 'Unidad de Tratamiento de Aguas Residuales', x: 7.5, y: 25 },
  { id: 'tanques', name: 'Tanques de Almacenamiento de Productos', x: 32.5, y: 48 },
  { id: 'naftas', name: 'Unidad Hidrotratadora de Naftas', x: 19.5, y: 47 },
  { id: 'azufre', name: 'Bloque de Azufre', x: 43, y: 56.5 },
  { id: 'gasaturado', name: 'Unidad de Gas Saturado', x: 46.3, y: 64.8 },
  { id: 'butano', name: 'Unidad de Isomerización de Butano', x: 50, y: 59.3 },
  { id: 'subestacion', name: 'Subestación eléctrica principal', x: 53, y: 83.3 },
  { id: 'aire', name: 'Aire comprimido', x: 57, y: 76.8 },
  { id: 'hidrogeno', name: 'Unidades Generadoras de Hidrógeno', x: 50, y: 72.3 },
  { id: 'aguapotable', name: 'Unidad de Agua Potable', x: 67, y: 70.3 },
  { id: 'enfriamiento', name: 'Torres de Enfriamiento', x: 69.8, y: 74.8 },
  { id: 'alquilacion', name: 'Unidad de Alquilación', x: 73, y: 59.3 },
  { id: 'gnp', name: 'Almacenamiento GNP', x: 74.5, y: 44.3 },
  { id: 'tea', name: 'Tea', x: 89, y: 31.3 },
  { id: 'evacuacion', name: 'Evacuación de productos', x: 19, y: 9.3 },
  { id: 'agualluvia', name: 'Piscinas de agua de lluvia', x: 71, y: 83.3 },
  { id: 'agualluvia2', name: 'Piscinas de agua de lluvia', x: 81.5, y: 61 },
  { id: 'piscruda', name: 'Piscinas de agua cruda', x: 27, y: 56.3 },
  { id: 'almaproducto', name: 'Tanques de almacenamiento de producto', x: 35, y: 26.3 },
];
export const unitById = (id) => REFINERY_UNITS.find((u) => u.id === id);
export const REFINERY_SITE = { name: 'Refinería de Cartagena', city: 'Cartagena, Mamonal', lat: 10.3218, lon: -75.51 };

/* ---------------- Equipos ACT-xxx (máquinas) ---------------- */
const SPARE_BY_CODE = Object.fromEntries(SPARES.map((s) => [s.code, s]));
const critText = (a) => [a.critical_operational && 'crítico operativo', a.critical_process && 'crítico de proceso'].filter(Boolean).join(' y ');

function machineFrom(a) {
  const model = EQUIPMENT_MODEL[a.equipment_type] ?? { type: 'pump', part: 'casing' };
  const spare = SPARE_BY_CODE[a.material_id];
  const linkedPart = partFor(a.material_description, model.type, model.part);
  const risk = spare?.risk ?? RISK.none;
  const components = MACHINE_TYPES[model.type].parts.map((p) => ({
    ...p,
    health: null,                               // sin telemetría
    linked: p.id === linkedPart,
    state: p.id === linkedPart && (risk.key === 'crit' || risk.key === 'warn') ? risk.key : null,
    badge: p.id === linkedPart ? a.material_id : null,
  }));
  return {
    id: a.equipment_id,
    tag: a.equipment_id,
    type: model.type,
    equipmentType: a.equipment_type,
    name: a.equipment_type,
    cls: a.class,
    area: `Clase ${a.class}${critText(a) ? `, ${critText(a)}` : ''}`,
    plant: plantOf(a.class),
    material: spare,
    asset: a,
    components,
    linkedPart,
    worst: components.find((c) => c.linked),
    risk,
    health: null,
    lastPlan: a.last_executed_plan,
    pendingPlans: a.pending_plans,
    openOrders: a.open_orders,
    downSince: null,
    live: null,                                 // estado de la capa en vivo (SIMULACIÓN) si el backend la sirve
  };
}

export const ALL_MACHINES = BOOT.assets.map(machineFrom);
export const MACHINES = Object.fromEntries(PLANTS.map((p) => [p.id, ALL_MACHINES.filter((m) => m.plant === p.id)]));
export const findMachine = (id) => ALL_MACHINES.find((m) => m.id === id);

// Repuestos de una máquina: el material del catálogo ligado al equipo
export const sparesFor = (machine) => (machine.material ? [machine.material] : []);

/* ---------------- Capa en vivo (backend, SIMULACIÓN) ----------------
   Copia el estado en vivo sobre las máquinas. Conserva el Date de la parada mientras no cambie
   el instante, para que la alarma no se repita. */
export function applyLive(live) {
  const snap = live.snapshot;
  if (!snap) return;
  for (const m of ALL_MACHINES) {
    const a = live.byId.get(m.id) ?? null;
    m.live = a;
    m.liveAlertBelow = snap.alert_below;
    if (!a) continue;
    if (a.status === 'stopped') {
      if (m._downMs !== a.stopped_since_ms) {
        m._downMs = a.stopped_since_ms;
        m.downSince = a.stopped_since_ms != null ? new Date(a.stopped_since_ms + live.offsetMs) : new Date();
      }
    } else {
      m._downMs = null;
      m.downSince = null;
    }
  }
}

/** Pieza dañada en vivo (la que eligió el teléfono) o, si no, la ligada al repuesto. */
export const livePart = (m) => (m.live?.component && MACHINE_TYPES[m.type].parts.some((p) => p.id === m.live.component) ? m.live.component : m.linkedPart);

/* ---------------- Capa de simulación local (respaldo si el backend no trae la capa en vivo) ----------------
   Marca un equipo como parado ahora. No cambia P0/P1/P2 ni ningún KPI. */
export function simulateFailure(id, at = new Date()) {
  const m = findMachine(id);
  if (m) m.downSince = at;
}
export function repairMachine(id) {
  const m = findMachine(id);
  if (m) m.downSince = null;
}
