// Datos de demostración. En producción vendrían de la API (SCADA / CMMS / ERP).
import { forecast as holtForecast } from './forecast';

// PRNG determinista para que los datos no cambien entre recargas
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(7);
const ri = (a, b) => Math.round(a + rand() * (b - a));

// Hora real de carga: todo lo relativo (paradas, órdenes, pérdidas) se calcula desde aquí
export const NOW = (() => { const d = new Date(); d.setSeconds(0, 0); return d; })();
// Día de corte del mes en curso para separar dato real de previsión en el dashboard
export const TODAY = NOW.getFullYear() === 2026 && NOW.getMonth() === 11 ? Math.min(30, NOW.getDate()) : 11;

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

/* ---------------- Tipos de máquina y sus componentes ---------------- */
export const MACHINE_TYPES = {
  pump: {
    label: 'Bomba centrífuga',
    parts: [
      { id: 'casing', name: 'Voluta / carcasa' },
      { id: 'impeller', name: 'Impulsor' },
      { id: 'seal', name: 'Sello mecánico' },
      { id: 'bearing', name: 'Soporte de rodamientos' },
      { id: 'coupling', name: 'Acople' },
      { id: 'motor', name: 'Motor eléctrico' },
      { id: 'base', name: 'Bancada' },
    ],
  },
  tank: {
    label: 'Recipiente a presión',
    parts: [
      { id: 'shell', name: 'Envolvente' },
      { id: 'heads', name: 'Cabezales' },
      { id: 'manway', name: 'Boca de hombre' },
      { id: 'nozzles', name: 'Tubuladuras' },
      { id: 'saddles', name: 'Silletas' },
    ],
  },
  shell: {
    label: 'Intercambiador carcasa-tubos',
    parts: [
      { id: 'shell', name: 'Carcasa' },
      { id: 'bundle', name: 'Haz tubular' },
      { id: 'channel', name: 'Cabezal de canal' },
      { id: 'cover', name: 'Tapa posterior' },
      { id: 'saddles', name: 'Silletas' },
    ],
  },
  plate: {
    label: 'Intercambiador de placas',
    parts: [
      { id: 'fixed', name: 'Placa bastidor fija' },
      { id: 'pack', name: 'Paquete de placas y juntas' },
      { id: 'pressure', name: 'Placa de presión' },
      { id: 'bars', name: 'Barras guía y tirantes' },
      { id: 'ports', name: 'Conexiones' },
    ],
  },
};

MACHINE_TYPES.cabinet = {
  label: 'Armario de control de motores',
  parts: [
    { id: 'enclosure', name: 'Envolvente' },
    { id: 'door', name: 'Puerta y juntas' },
    { id: 'drive', name: 'Variador de frecuencia' },
    { id: 'breakers', name: 'Protecciones' },
    { id: 'fans', name: 'Ventilación' },
  ],
};

// Prioridad de reparación: equipo parado o algún componente por debajo del 45 %
export const isPriority = (m) => !!m.downSince || m.worst.health < 45;
export const priorityScore = (m) => (m.downSince ? 0 : 100) + m.worst.health;

export function healthState(h) {
  if (h >= 80) return { key: 'good', label: 'Operativo' };
  if (h >= 60) return { key: 'watch', label: 'Vigilancia' };
  if (h >= 40) return { key: 'warn', label: 'Alerta' };
  return { key: 'crit', label: 'Crítico' };
}

function mk(tag, type, name, area, parts, extra = {}) {
  const comps = MACHINE_TYPES[type].parts.map((p) => ({
    ...p,
    health: parts[p.id] ?? ri(82, 98),
  }));
  const min = Math.min(...comps.map((c) => c.health));
  const avg = comps.reduce((s, c) => s + c.health, 0) / comps.length;
  const health = Math.round(avg * 0.35 + min * 0.65);
  const worst = comps.reduce((a, b) => (b.health < a.health ? b : a));
  return {
    id: tag,
    tag,
    type,
    name,
    area,
    components: comps,
    health,
    worst,
    lossPerHour: extra.lossPerHour ?? ri(600, 2400),
    lastMaint: extra.lastMaint ?? `2026-${String(ri(6, 11)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`,
    rul: extra.rul ?? Math.max(3, Math.round((min - 28) * 1.1 + ri(-3, 3))),
    confidence: extra.confidence ?? ri(78, 94),
    downSince: extra.downSince ?? null,
    cascade: extra.cascade ?? [],
    ...extra,
  };
}

// site: unidad de la refinería donde está la planta (ver REFINERY_UNITS)
export const PLANTS = [
  { id: 'A', name: 'Planta A', city: 'Línea de proceso térmico', site: 'servindustriales' },
  { id: 'B', name: 'Planta B', city: 'Línea de envasado', site: 'tanques' },
  { id: 'C', name: 'Planta C', city: 'Tratamiento de aguas', site: 'trataguas' },
];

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

export const MACHINES = {
  A: [
    mk('TK-201', 'tank', 'Tanque pulmón de condensado', 'Sala térmica · Nivel 0', { manway: 86 }),
    mk('BC-101', 'pump', 'Bomba de alimentación de caldera', 'Sala térmica · Nivel 0', { motor: 34, bearing: 61, seal: 72 }, {
      lossPerHour: 1850,
      lastMaint: '2026-08-14',
      rul: 9,
      confidence: 87,
      downSince: null,
      // Cascada: qué otras máquinas se detienen o pierden rendimiento si esta falla
      cascade: [
        { machine: 'MCU-01', risk: 'high', why: 'Disparo por sobrecorriente del arrancador', children: [
          { machine: 'HB-07', risk: 'high', why: 'Sin alimentación del armario', children: [] },
        ] },
        { machine: 'IC-301', risk: 'low', why: 'Caudal de agua de alimentación reducido', children: [
          { machine: 'IP-402', risk: 'low', why: 'Menor temperatura de entrada', children: [] },
        ] },
      ],
    }),
    mk('MCU-01', 'cabinet', 'Armario de control de motores', 'Sala eléctrica · CCM 1', { drive: 74, fans: 69 }, {
      lossPerHour: 960,
      cascade: [{ machine: 'HB-07', risk: 'high', why: 'Sin alimentación del armario', children: [] }],
    }),
    mk('HB-07', 'pump', 'Hidrobomba de servicio', 'Sala térmica · Nivel 0', { seal: 77 }, { lossPerHour: 720 }),
    mk('IC-301', 'shell', 'Intercambiador de precalentamiento', 'Sala térmica · Nivel 1', { bundle: 71, channel: 79 }, {
      cascade: [{ machine: 'IP-401', risk: 'med', why: 'Menor temperatura de entrada', children: [] }],
    }),
    mk('IP-401', 'plate', 'Intercambiador de placas 1', 'Pasteurización · L1', { pack: 84 }),
    mk('IP-402', 'plate', 'Intercambiador de placas 2', 'Pasteurización · L1', { pack: 58, ports: 70 }, {
      downSince: new Date(NOW.getTime() - 3.4 * 3600 * 1000),
      lossPerHour: 1240,
    }),
    mk('IP-403', 'plate', 'Intercambiador de placas 3', 'Pasteurización · L2', {}),
    mk('IP-404', 'plate', 'Intercambiador de placas 4', 'Pasteurización · L2', { bars: 76 }),
    mk('IP-405', 'plate', 'Intercambiador de placas 5', 'Pasteurización · L3', { pack: 47 }),
  ],
  B: [
    mk('BC-110', 'pump', 'Bomba de transferencia de jarabe', 'Envasado · Zona 2', { seal: 66 }),
    mk('TK-210', 'tank', 'Tanque de mezcla', 'Envasado · Zona 1', {}),
    mk('IP-410', 'plate', 'Enfriador de producto', 'Envasado · Zona 2', { pack: 74 }),
    mk('IC-310', 'shell', 'Condensador de vapor', 'Servicios', {}),
    mk('BC-111', 'pump', 'Bomba CIP', 'Envasado · CIP', { impeller: 52 }),
  ],
  C: [
    mk('BC-120', 'pump', 'Bomba de captación', 'Captación', { bearing: 69 }),
    mk('TK-220', 'tank', 'Depósito de floculante', 'Dosificación', { nozzles: 63 }),
    mk('BC-121', 'pump', 'Bomba de retrolavado', 'Filtración', {}),
    mk('IP-420', 'plate', 'Recuperador de calor', 'Lodos', {}),
  ],
};

export const ALL_MACHINES = Object.entries(MACHINES).flatMap(([plant, list]) =>
  list.map((m) => ({ ...m, plant }))
);
export const findMachine = (id) => ALL_MACHINES.find((m) => m.id === id);

/* ---------------- Inventario de repuestos ---------------- */
const SUPPLIERS = ['Grundfos Ibérica', 'SKF Distribución', 'Alfa Laval Service', 'WEG Motores', 'John Crane', 'Indusval S.A.', 'Tecnoflow'];
const LOCS = ['B1', 'B2', 'B3'];

const SPARE_DEFS = [
  ['Motor trifásico 15 kW IE3', 'pump', 'motor', 'WEG Motores', 2, 1, 4200, 21],
  ['Rodamiento 6309-2Z/C3', 'pump', 'bearing', 'SKF Distribución', 6, 8, 38, 5],
  ['Rodamiento 6311-2RS', 'pump', 'bearing', 'SKF Distribución', 14, 6, 52, 5],
  ['Sello mecánico tipo 21 Ø45', 'pump', 'seal', 'John Crane', 3, 4, 310, 14],
  ['Impulsor AISI 316 Ø250', 'pump', 'impeller', 'Grundfos Ibérica', 1, 1, 980, 30],
  ['Acople elástico N-Eupex B110', 'pump', 'coupling', 'Indusval S.A.', 4, 2, 145, 7],
  ['Junta voluta EPDM', 'pump', 'casing', 'Grundfos Ibérica', 22, 10, 12, 7],
  ['Kit de juntas NBR M10 (x40)', 'plate', 'pack', 'Alfa Laval Service', 2, 3, 1650, 18],
  ['Placa AISI 316 M10-BFG', 'plate', 'pack', 'Alfa Laval Service', 35, 20, 96, 18],
  ['Tirante M30 x 1200', 'plate', 'bars', 'Indusval S.A.', 8, 4, 64, 6],
  ['Manguito de conexión DN80', 'plate', 'ports', 'Tecnoflow', 5, 4, 88, 9],
  ['Haz tubular U 3/4" (rehabilitado)', 'shell', 'bundle', 'Tecnoflow', 0, 1, 12800, 45],
  ['Junta espirometálica DN300', 'shell', 'channel', 'Indusval S.A.', 9, 6, 74, 6],
  ['Tapones de tubo cónicos (x50)', 'shell', 'bundle', 'Tecnoflow', 3, 2, 120, 8],
  ['Junta boca de hombre DN500', 'tank', 'manway', 'Indusval S.A.', 4, 2, 95, 7],
  ['Válvula de seguridad 1" 10 bar', 'tank', 'nozzles', 'Tecnoflow', 2, 2, 410, 12],
  ['Ánodo de sacrificio Mg', 'tank', 'shell', 'Indusval S.A.', 6, 4, 58, 10],
  ['Ventilador motor 15 kW', 'pump', 'motor', 'WEG Motores', 3, 1, 70, 10],
  ['Caja de bornes IP55', 'pump', 'motor', 'WEG Motores', 1, 2, 115, 10],
  ['Grasa Li EP2 (cartucho)', 'pump', 'bearing', 'SKF Distribución', 40, 24, 9, 3],
  ['Junta placa de presión', 'plate', 'pressure', 'Alfa Laval Service', 6, 4, 42, 18],
  ['Pernos de anclaje M20 (x8)', 'pump', 'base', 'Indusval S.A.', 10, 4, 36, 4],
  ['Variador 18,5 kW 400 V', 'cabinet', 'drive', 'WEG Motores', 1, 1, 2650, 25],
  ['Ventilador de armario 230 V', 'cabinet', 'fans', 'Tecnoflow', 2, 3, 85, 6],
  ['Guardamotor 25–32 A', 'cabinet', 'breakers', 'Indusval S.A.', 4, 2, 120, 5],
];

export const SPARES = SPARE_DEFS.map(([name, type, part, supplier, qty, min, cost, lead], i) => {
  const code = `RP-${String(1040 + i * 7).padStart(5, '0')}`;
  const expDays = ri(-20, 900);
  const expiry = new Date(NOW.getTime() + expDays * 86400000);
  // 24 meses de consumo: nivel + tendencia + estacionalidad + ruido
  const base = Math.max(1, min * 0.5 + rand() * min);
  const trend = 0.015 + rand() * 0.035;
  const phase = rand() * Math.PI * 2;
  const history = Array.from({ length: 24 }, (_, t) =>
    Math.max(0, Math.round(base * (1 + trend * t) + base * 0.1 * Math.sin((2 * Math.PI * t) / 12 + phase) + (rand() - 0.5) * base * 0.3))
  );
  const consumption = history.slice(-12);
  const fc = holtForecast(history, 6).points;
  const forecast = fc.slice(0, 3).map((p) => Math.round(p.mean));
  const compatibles = ALL_MACHINES.filter((m) => m.type === type).map((m) => m.id);
  return {
    code,
    name,
    type,
    part,
    supplier,
    altSupplier: rand() > 0.45 ? SUPPLIERS[(SUPPLIERS.indexOf(supplier) + 2) % SUPPLIERS.length] : null,
    qty,
    min,
    cost,
    lead,
    expiry: ['seal', 'pack', 'channel', 'manway', 'casing', 'pressure', 'bearing'].includes(part) ? expiry : null,
    location: `${LOCS[i % 3]} · ${String.fromCharCode(65 + (i % 6))}-${String(ri(1, 24)).padStart(2, "0")}`,
    history,
    consumption,
    forecast,
    forecastFull: fc,
    compatibles,
  };
});

export const sparesFor = (machine, partId) =>
  SPARES.filter((s) => s.type === machine.type && (!partId || s.part === partId));

/* ---------------- Proveedores ----------------
   Datos de demostración. PRNG propio para no alterar el resto de datos.
   Distancias en línea recta desde la refinería (Mamonal, Cartagena). */
const srand = mulberry32(101);
const sr = (a, b) => a + srand() * (b - a);
export const REFINERY_SITE = { name: 'Refinería de Cartagena', city: 'Cartagena, Mamonal', lat: 10.3218, lon: -75.51 };

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearingDeg(a, b) {
  const y = Math.sin(((b.lon - a.lon) * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180);
  const x = Math.cos((a.lat * Math.PI) / 180) * Math.sin((b.lat * Math.PI) / 180) -
    Math.sin((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.cos(((b.lon - a.lon) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const SUPPLIER_DEFS = [
  ['Grundfos Ibérica', 'Bombas y repuestos hidráulicos', 'Fabricante', 'Bogotá', 'Zona Franca de Bogotá', 4.668, -74.145, ['ISO 9001', 'API 610']],
  ['SKF Distribución', 'Rodamientos y lubricación', 'Distribuidor', 'Barranquilla', 'Vía 40, zona industrial', 10.988, -74.789, ['Distribuidor autorizado SKF', 'ISO 9001']],
  ['Alfa Laval Service', 'Intercambiadores y juntas', 'Servicio técnico', 'Cartagena', 'Mamonal km 5', 10.34, -75.498, ['ISO 9001', 'Taller certificado']],
  ['WEG Motores', 'Motores y variadores', 'Fabricante', 'Medellín', 'Itagüí, zona industrial', 6.172, -75.611, ['IECEx', 'ISO 14001']],
  ['John Crane', 'Sellos mecánicos', 'Fabricante', 'Bogotá', 'Fontibón', 4.678, -74.146, ['API 682', 'ISO 9001']],
  ['Indusval S.A.', 'Valvulería, juntas y tornillería', 'Distribuidor', 'Cartagena', 'El Bosque', 10.399, -75.507, ['ISO 9001']],
  ['Tecnoflow', 'Tubería, conexiones e instrumentación', 'Distribuidor', 'Bucaramanga', 'Girón', 7.07, -73.169, ['RETIE']],
];
export const supplierId = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Segunda fuente coherente con la especialidad de cada proveedor (tipo de equipo y pieza)
const CAPABLE = {
  'pump.motor': ['WEG Motores', 'Grundfos Ibérica'],
  'pump.bearing': ['SKF Distribución', 'Indusval S.A.'],
  'pump.seal': ['John Crane', 'Grundfos Ibérica'],
  'pump.impeller': ['Grundfos Ibérica', 'Indusval S.A.'],
  'pump.coupling': ['Indusval S.A.', 'SKF Distribución'],
  'pump.casing': ['Grundfos Ibérica', 'Indusval S.A.'],
  'pump.base': ['Indusval S.A.', 'Tecnoflow'],
  plate: ['Alfa Laval Service', 'Tecnoflow', 'Indusval S.A.'],
  shell: ['Alfa Laval Service', 'Tecnoflow', 'Indusval S.A.'],
  tank: ['Indusval S.A.', 'Tecnoflow'],
  cabinet: ['WEG Motores', 'Tecnoflow', 'Indusval S.A.'],
};

// Cotizaciones por repuesto: el proveedor habitual al costo de catálogo; el alternativo con su propio precio y plazo
SPARES.forEach((s) => {
  if (s.altSupplier) {
    const options = (CAPABLE[`${s.type}.${s.part}`] ?? CAPABLE[s.type] ?? []).filter((n) => n !== s.supplier);
    s.altSupplier = options.length ? options[Math.floor(srand() * options.length)] : null;
  }
  s.quotes = [{ supplier: s.supplier, price: s.cost, lead: s.lead, primary: true }];
  if (s.altSupplier) {
    s.quotes.push({ supplier: s.altSupplier, price: Math.round(s.cost * sr(0.88, 1.16)), lead: Math.max(2, Math.round(s.lead * sr(0.7, 1.5))), primary: false });
  }
});

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const median = (xs) => { const v = [...xs].sort((a, b) => a - b); const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const quantile = (xs, q) => { const v = [...xs].sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(q * v.length))]; };

// Pesos de la puntuación general (suman 1)
export const SCORE_WEIGHTS = [
  { id: 'lead', label: 'Plazo', w: 0.3 },
  { id: 'onTime', label: 'Cumplimiento', w: 0.25 },
  { id: 'price', label: 'Precio', w: 0.2 },
  { id: 'quality', label: 'Calidad', w: 0.15 },
  { id: 'distance', label: 'Cercanía', w: 0.1 },
];

export const SUPPLIERS_INFO = SUPPLIER_DEFS.map(([name, category, kind, city, zone, lat, lon, certs]) => {
  const offers = SPARES.flatMap((s) => s.quotes.filter((q) => q.supplier === name).map((q) => {
    const best = Math.min(...s.quotes.map((x) => x.price));
    const fastest = Math.min(...s.quotes.map((x) => x.lead));
    const others = s.quotes.filter((x) => x.supplier !== name);
    return { spare: s.code, name: s.name, type: s.type, part: s.part, price: q.price, lead: q.lead, primary: q.primary, best, fastest, others, compared: s.quotes.length > 1 };
  }));
  const leads = offers.map((o) => o.lead);
  const compared = offers.filter((o) => o.compared);
  const priceIndex = compared.length ? compared.reduce((a, o) => a + o.price / o.best, 0) / compared.length : 1;
  const distanceKm = haversineKm(REFINERY_SITE, { lat, lon });
  const roadKm = distanceKm * 1.3; // factor de ruta sobre la línea recta
  const m = {
    leadP50: leads.length ? median(leads) : null,
    leadP90: leads.length ? quantile(leads, 0.9) : null,
    onTime: sr(0.78, 0.98),
    delayDays: sr(0.5, 6),
    quality: +sr(3.7, 4.9).toFixed(1),
    responseHours: Math.round(sr(4, 48)),
    orders12m: Math.round(sr(10, 64)),
  };
  const parts = {
    lead: m.leadP50 == null ? 50 : clamp(100 - m.leadP50 * 2.2),
    onTime: clamp((m.onTime - 0.6) / 0.4 * 100),
    price: clamp(100 - (priceIndex - 1) * 400),
    quality: clamp((m.quality - 3) / 2 * 100),
    distance: clamp(100 - roadKm / 9),
  };
  const score = Math.round(SCORE_WEIGHTS.reduce((a, c) => a + parts[c.id] * c.w, 0));
  return {
    id: supplierId(name), name, category, kind, city, zone, lat, lon, certs,
    offers, priceIndex, comparedCount: compared.length,
    distanceKm, roadKm, transitHours: roadKm / 55, bearing: bearingDeg(REFINERY_SITE, { lat, lon }),
    ...m, parts, score,
  };
});
export const findSupplier = (idOrName) => SUPPLIERS_INFO.find((s) => s.id === idOrName || s.name === idOrName);

export function scoreState(v) {
  if (v >= 80) return { key: 'good', label: 'Preferente' };
  if (v >= 65) return { key: 'watch', label: 'Aprobado' };
  if (v >= 50) return { key: 'warn', label: 'En observación' };
  return { key: 'crit', label: 'Crítico' };
}

/* ---------------- Histórico: incidencias e intervenciones ---------------- */
const PEOPLE = {
  jp: { name: 'J. Pérez', initials: 'JP', color: '#338ced' },
  mr: { name: 'M. Rojas', initials: 'MR', color: '#e76624' },
  lc: { name: 'L. Castro', initials: 'LC', color: '#00a888' },
  ag: { name: 'A. Gómez', initials: 'AG', color: '#9887ef' },
  ia: { name: 'Modelo predictivo', initials: 'IA', color: '#5b6470' },
};
export { PEOPLE };

const d = (days, h = 0) => new Date(NOW.getTime() - days * 86400000 - h * 3600000);

export const WORK_ORDERS = [
  {
    id: 1187, kind: 'incidencia', open: true, title: 'Temperatura de devanado del motor sobre umbral (92 °C)', machine: 'BC-101', part: 'motor',
    labels: ['crítico', 'predictivo', 'eléctrico'], author: 'ia', assignees: ['jp', 'mr'], created: d(0, 5), comments: 6,
    linked: 1188, downtime: 0, cost: 0,
    timeline: [
      { t: d(0, 5), who: 'ia', type: 'open', text: 'Anomalía detectada: tendencia creciente de temperatura de devanado (+0,8 °C/día). RUL estimado 9 días, confianza 87 %.' },
      { t: d(0, 4.6), who: 'jp', type: 'assign', text: 'asignó a M. Rojas' },
      { t: d(0, 4), who: 'mr', type: 'comment', text: 'Termografía confirma punto caliente en el lado acople. Vibración 4,1 mm/s en rodamiento LA.' },
      { t: d(0, 3), who: 'jp', type: 'link', text: 'vinculó la intervención 1188, sustitución de motor' },
      { t: d(0, 2), who: 'mr', type: 'stock', text: 'reservó RP-01040, motor trifásico 15 kW IE3' },
    ],
    checklist: [
      { t: 'Termografía de devanado', done: true },
      { t: 'Medición de aislamiento (megger)', done: true },
      { t: 'Análisis de vibraciones LA/LOA', done: false },
      { t: 'Programar parada con producción', done: false },
    ],
  },
  {
    id: 1188, kind: 'intervencion', open: true, status: 'revision', title: 'Sustitución de motor 15 kW y alineación láser', machine: 'BC-101', part: 'motor',
    labels: ['correctivo programado', 'eléctrico'], author: 'jp', assignees: ['mr'], created: d(0, 3), comments: 2, fixes: 1187,
    materials: ['RP-01040', 'RP-01075', 'RP-01187'], downtime: 4, cost: 4950,
    timeline: [
      { t: d(0, 3), who: 'jp', type: 'open', text: 'Propone sustituir motor y acople. Ventana sugerida por el modelo: sábado 14/12, turno C (menor impacto: −62 % de pérdida).' },
      { t: d(0, 2), who: 'mr', type: 'stock', text: 'Materiales reservados: 1 motor, 1 acople, 1 juego de pernos.' },
      { t: d(0, 1), who: 'ag', type: 'review', text: 'solicitó cambios: añadir prueba de vibración tras arranque.' },
    ],
    checklist: [
      { t: 'Bloqueo y etiquetado (LOTO)', done: false },
      { t: 'Desmontaje motor y acople', done: false },
      { t: 'Montaje y alineación láser', done: false },
      { t: 'Prueba de vibración tras arranque', done: false },
    ],
  },
  {
    id: 1184, kind: 'incidencia', open: true, title: 'Fuga externa en paquete de placas', machine: 'IP-402', part: 'pack',
    labels: ['alta', 'mecánico'], author: 'lc', assignees: ['lc'], created: d(0, 3.4), comments: 4, downtime: 3.4, cost: 0,
    timeline: [
      { t: d(0, 3.4), who: 'lc', type: 'open', text: 'Goteo visible entre placas 14 y 15. Equipo detenido por seguridad.' },
      { t: d(0, 2.8), who: 'lc', type: 'stock', text: 'Kit de juntas NBR M10: stock 2, mínimo 3. Solicitud de compra generada.' },
    ],
    checklist: [
      { t: 'Aislar y drenar circuito', done: true },
      { t: 'Abrir bastidor y localizar junta', done: false },
      { t: 'Sustituir juntas', done: false },
    ],
  },
  {
    id: 1179, kind: 'incidencia', open: true, title: 'Ensuciamiento en haz tubular: ΔT de aproximación −4 °C', machine: 'IC-301', part: 'bundle',
    labels: ['media', 'predictivo', 'proceso'], author: 'ia', assignees: ['ag'], created: d(2, 1), comments: 3, downtime: 0, cost: 0,
    timeline: [{ t: d(2, 1), who: 'ia', type: 'open', text: 'Coeficiente global U −11 % en 30 días. Limpieza recomendada antes de 21 días.' }],
    checklist: [{ t: 'Confirmar con datos de proceso', done: true }, { t: 'Planificar limpieza química', done: false }],
  },
  {
    id: 1176, kind: 'intervencion', open: true, status: 'aprobada', title: 'Limpieza química CIP del haz tubular', machine: 'IC-301', part: 'bundle',
    labels: ['preventivo'], author: 'ag', assignees: ['ag', 'lc'], created: d(2, 0), comments: 1, fixes: 1179, materials: ['RP-01131'], downtime: 6, cost: 820,
    timeline: [{ t: d(2, 0), who: 'ag', type: 'open', text: 'Programada para 18/12. Aprobada por jefe de turno.' }],
    checklist: [{ t: 'Preparar solución ácida 3 %', done: false }, { t: 'Circular 4 h a 60 °C', done: false }],
  },
  {
    id: 1170, kind: 'incidencia', open: true, title: 'Desgaste de juntas: pérdida de presión diferencial', machine: 'IP-405', part: 'pack',
    labels: ['alta', 'predictivo'], author: 'ia', assignees: [], created: d(4, 2), comments: 0, downtime: 0, cost: 0,
    timeline: [{ t: d(4, 2), who: 'ia', type: 'open', text: 'Presión diferencial fuera de banda en 3 de los últimos 5 ciclos.' }],
    checklist: [],
  },
  {
    id: 1162, kind: 'intervencion', open: false, status: 'cerrada', title: 'Cambio de rodamientos lado acople', machine: 'BC-101', part: 'bearing',
    labels: ['correctivo', 'mecánico'], author: 'mr', assignees: ['mr'], created: d(19), closed: d(18), comments: 5, materials: ['RP-01047', 'RP-01173'], downtime: 3.5, cost: 410,
    timeline: [
      { t: d(19), who: 'mr', type: 'open', text: 'Ruido en rodamiento LA. Vibración 6,3 mm/s.' },
      { t: d(18, 4), who: 'mr', type: 'stock', text: 'Consumidos 2 × RP-01047 y 1 × RP-01173.' },
      { t: d(18), who: 'jp', type: 'close', text: 'Cerrada. Vibración tras intervención: 1,8 mm/s.' },
    ],
    checklist: [{ t: 'Sustitución rodamientos', done: true }, { t: 'Lubricación', done: true }],
  },
  {
    id: 1150, kind: 'intervencion', open: false, status: 'cerrada', title: 'Preventivo trimestral: inspección boca de hombre', machine: 'TK-201', part: 'manway',
    labels: ['preventivo'], author: 'lc', assignees: ['lc'], created: d(34), closed: d(33), comments: 1, materials: ['RP-01138'], downtime: 2, cost: 95,
    timeline: [{ t: d(34), who: 'lc', type: 'open', text: 'Inspección visual y cambio de junta.' }, { t: d(33), who: 'lc', type: 'close', text: 'Sin hallazgos relevantes.' }],
    checklist: [{ t: 'Inspección visual', done: true }],
  },
  {
    id: 1144, kind: 'incidencia', open: false, title: 'Alarma de nivel alto intermitente', machine: 'TK-201', part: 'nozzles',
    labels: ['baja', 'instrumentación'], author: 'ag', assignees: ['ag'], created: d(41), closed: d(40), comments: 2, downtime: 0, cost: 0,
    timeline: [{ t: d(41), who: 'ag', type: 'open', text: 'Falsa alarma por sensor sucio.' }, { t: d(40), who: 'ag', type: 'close', text: 'Sensor limpiado y recalibrado.' }],
    checklist: [],
  },
  {
    id: 1131, kind: 'intervencion', open: false, status: 'cerrada', title: 'Sustitución de sello mecánico', machine: 'BC-101', part: 'seal',
    labels: ['correctivo', 'mecánico'], author: 'mr', assignees: ['mr', 'jp'], created: d(63), closed: d(62), comments: 3, materials: ['RP-01061'], downtime: 5, cost: 690,
    timeline: [{ t: d(63), who: 'mr', type: 'open', text: 'Fuga en sello.' }, { t: d(62), who: 'mr', type: 'close', text: 'Sello sustituido, prueba hidrostática OK.' }],
    checklist: [],
  },
];

/* ---------------- Producción y modelo (dashboard) ---------------- */
// Diciembre 2026: días 1-11 reales, 12-31 previstos. Valores en miles de USD por día.
export const DAILY = Array.from({ length: 31 }, (_, i) => {
  const day = i + 1;
  const weekend = [6, 0].includes(new Date(2026, 11, day).getDay());
  const base = (weekend ? 62 : 84) + Math.sin(day / 3) * 4 + (rand() - 0.5) * 6;
  const stopHit = day === 4 || day === 9 ? -18 : 0;
  const normal = Math.max(30, base + stopHit);
  const optimized = Math.max(normal, base * 1.085 + stopHit * 0.25 + (rand() - 0.3) * 2);
  return {
    day,
    label: `${day} dic`,
    real: day <= TODAY,
    normal: +normal.toFixed(1),
    optimized: +optimized.toFixed(1),
  };
});

export const MONTHLY = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'].map((m, i) => {
  const v = 2050 + i * 28 + Math.sin(i) * 90 + (rand() - 0.5) * 60;
  return { month: m, value: Math.round(v), forecast: i === 11 };
});

export const STOP_CAUSES = [
  { cause: 'Fallo mecánico', hours: 31 },
  { cause: 'Fallo eléctrico', hours: 22 },
  { cause: 'Espera de repuesto', hours: 18 },
  { cause: 'Limpieza / CIP', hours: 14 },
  { cause: 'Cambio de formato', hours: 9 },
  { cause: 'Instrumentación', hours: 6 },
];

/* ---------------- Simulación de falla (demostración del sistema de alarma) ---------------- */
// Marca una máquina como parada ahora mismo. Muta los objetos compartidos para que
// todas las vistas (planta, ficha, cascada) la vean igual.
export function simulateFailure(id, at = new Date()) {
  Object.values(MACHINES).flat().concat(ALL_MACHINES).filter((m) => m.id === id).forEach((m) => { m.downSince = at; });
}
