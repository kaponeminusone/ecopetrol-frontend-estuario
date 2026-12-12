// Datos de arranque: se piden antes de montar la app para que data.js construya
// máquinas, repuestos y proveedores con datos reales (sin imports asíncronos en cada página).
import { api } from './client';

export const BOOT = { ready: false };

const ENDPOINTS = {
  meta: ['/api/meta'],
  assets: ['/api/assets'],
  materials: ['/api/materials', { page_size: 200 }],
  recP2: ['/api/recommendations', { scenario: 'P2', page_size: 200 }],
  recP1: ['/api/recommendations', { scenario: 'P1', page_size: 200 }],
  opportunities: ['/api/opportunities', { page_size: 200 }],
  suppliers: ['/api/suppliers'],
  plans: ['/api/plans'],
  orders: ['/api/purchase-orders'],
  dashboard: ['/api/dashboard'],
};

export async function boot(onProgress) {
  const keys = Object.keys(ENDPOINTS);
  let done = 0;
  const results = await Promise.all(keys.map((k) => api(...ENDPOINTS[k]).then((r) => {
    done += 1;
    onProgress?.(done / keys.length);
    return r;
  })));
  keys.forEach((k, i) => { BOOT[k] = results[i].data; });
  BOOT.responseMeta = results[0].meta;
  BOOT.ready = true;
  return BOOT;
}
