/* Modelos 3D provisionales y sus piezas (no depende del backend: lo usan también los renders del cajón) */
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
