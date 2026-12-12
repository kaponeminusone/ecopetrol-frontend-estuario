// Cliente de la API RDOP (backend-econova). Toda respuesta 200 es { meta, data };
// los errores son { error: { code, message, details } }. Contrato: docs/api/openapi.yaml.

const BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function url(path, params) {
  const qs = params
    ? new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    : '';
  return `${BASE}${path}${qs ? `?${qs}` : ''}`;
}

export async function api(path, params) {
  let res;
  try {
    res = await fetch(url(path, params), { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No se pudo conectar con el backend');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'HTTP', body?.error?.message ?? res.statusText);
  return body;
}

// Caché en memoria por URL: cada recurso se pide una sola vez por sesión (los resultados son inmutables por corrida)
const cache = new Map();
export function cached(path, params) {
  const key = url(path, params);
  if (!cache.has(key)) {
    const p = api(path, params).catch((e) => { cache.delete(key); throw e; });
    cache.set(key, p);
  }
  return cache.get(key);
}
