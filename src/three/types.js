/* Modelos 3D y sus piezas (no depende del backend: lo usan también los renders del cajón).
   - faithful: modelo fiel al equipo del Excel (adaptado de farid15berrio10-a11y/demo-de-fary, licencia MIT).
   - box: el equipo aún no tiene modelo propio y se muestra como caja de almacenamiento o paquetería. */
export const MACHINE_TYPES = {
  act014: {
    label: 'Bomba centrífuga ACT-014',
    faithful: true,
    parts: [
      { id: 'succion', name: 'Boca de succión DN80' },
      { id: 'carcasa', name: 'Carcasa voluta' },
      { id: 'descarga', name: 'Boca de descarga DN50' },
      { id: 'rodete', name: 'Rodete' },
      { id: 'eje', name: 'Eje' },
      { id: 'sello', name: 'Sello mecánico' },
      { id: 'rodamiento', name: 'Rodamiento' },
      { id: 'acople', name: 'Acople' },
      { id: 'guardia', name: 'Protección del acople' },
      { id: 'base', name: 'Bancada' },
    ],
  },
  act012: {
    label: 'Motor eléctrico ACT-012',
    faithful: true,
    parts: [
      { id: 'motor', name: 'Motor trifásico TEFC' },
      { id: 'eje', name: 'Eje con chaveta' },
      { id: 'acople', name: 'Medio acople' },
      { id: 'ventilador', name: 'Ventilador y cubierta' },
      { id: 'terminal', name: 'Caja de terminales' },
      { id: 'base', name: 'Bancada' },
    ],
  },
  bin: {
    label: 'Caja plástica de almacenamiento',
    box: true,
    parts: [
      { id: 'body', name: 'Caja del repuesto' },
      { id: 'lid', name: 'Tapa' },
      { id: 'label', name: 'Etiqueta' },
      { id: 'pallet', name: 'Estiba' },
    ],
  },
  crate: {
    label: 'Caja de madera',
    box: true,
    parts: [
      { id: 'body', name: 'Caja del repuesto' },
      { id: 'lid', name: 'Tapa' },
      { id: 'straps', name: 'Flejes' },
      { id: 'pallet', name: 'Estiba' },
    ],
  },
  parcel: {
    label: 'Cajas de paquetería',
    box: true,
    parts: [
      { id: 'body', name: 'Cajas del repuesto' },
      { id: 'tape', name: 'Cinta de cierre' },
      { id: 'label', name: 'Guía de envío' },
      { id: 'pallet', name: 'Estiba' },
    ],
  },
  /* Modelos genéricos anteriores: se conservan como respaldo, ya no se asignan a equipos */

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
  cabinet: {
    label: 'Armario de control de motores',
    parts: [
      { id: 'enclosure', name: 'Envolvente' },
      { id: 'door', name: 'Puerta y juntas' },
      { id: 'drive', name: 'Variador de frecuencia' },
      { id: 'breakers', name: 'Protecciones' },
      { id: 'fans', name: 'Ventilación' },
    ],
  },
};

export const BOX_TYPES = ['bin', 'crate', 'parcel'];

// Texto para la UI: deja claro si el 3D es fiel, una caja provisional o un modelo de referencia
export function modelCaption(type) {
  const t = MACHINE_TYPES[type];
  if (!t) return '';
  if (t.faithful) return `Modelo 3D fiel: ${t.label.toLowerCase().replace(/act-0/g, 'ACT-0')}`;
  if (t.box) return `Sin modelo 3D propio: se muestra como ${t.label.toLowerCase()}`;
  return `Modelo 3D de referencia: ${t.label.toLowerCase()}`;
}
