// Capa en vivo (SIMULACIÓN) servida por el backend en memoria: /api/live/* y /api/devices/*.
// Consulta larga: GET /api/live/assets?since=<versión>&wait=25 responde en cuanto algo cambia.
// No toca P0/P1/P2 ni los KPIs: solo pinta paradas, salud y consumo de repuestos.
import { useEffect, useState } from 'react';
import { url, ApiError } from './client';

const WAIT_S = 25;

export const LIVE = {
  status: 'connecting',   // connecting | online | offline | unavailable (backend sin capa en vivo)
  snapshot: null,
  byId: new Map(),
  offsetMs: 0,            // reloj local − reloj del servidor
};

const subs = new Set();
const notify = () => subs.forEach((f) => f(LIVE));
export function subscribeLive(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

function apply(snapshot) {
  LIVE.snapshot = snapshot;
  LIVE.byId = new Map(snapshot.assets.map((a) => [a.equipment_id, a]));
  LIVE.offsetMs = Date.now() - snapshot.server_time_ms;
  LIVE.status = 'online';
}

/** Hora local equivalente a un instante del servidor (ms). */
export const serverDate = (ms) => (ms == null ? null : new Date(ms + LIVE.offsetMs));

let running = false;
export function startLive() {
  if (running) return;
  running = true;
  (async () => {
    let since = null;
    let backoff = 1000;
    for (;;) {
      try {
        const res = await fetch(url('/api/live/assets', since == null ? null : { since, wait: WAIT_S }), { headers: { Accept: 'application/json' } });
        if (res.status === 404 || res.status === 503) {
          // Backend sin assets o sin resultados: la app sigue con su simulación local
          LIVE.status = 'unavailable';
          notify();
          await sleep(15000);
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.json();
        const changed = body.data.version !== since;
        apply(body.data);
        since = body.data.version;
        backoff = 1000;
        if (changed) notify();
      } catch {
        const was = LIVE.status;
        LIVE.status = 'offline';
        if (was !== 'offline') notify();
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 10000);
      }
    }
  })();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** POST JSON a la capa en vivo. Devuelve `data` o lanza ApiError. */
export async function livePost(path, body) {
  let res;
  try {
    res = await fetch(url(path), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : '{}',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No se pudo conectar con el backend');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'HTTP', json?.error?.message ?? res.statusText);
  return json.data;
}

export const damage = (id, body) => livePost(`/api/live/assets/${id}/damage`, body);
export const repairLive = (id) => livePost(`/api/live/assets/${id}/repair`);
export const resetLive = () => livePost('/api/live/reset');

/** Re-renderiza con cada cambio de la capa en vivo; devuelve LIVE. */
export function useLive() {
  const [, setN] = useState(0);
  useEffect(() => {
    startLive();
    return subscribeLive(() => setN((n) => n + 1));
  }, []);
  return LIVE;
}

export const CAUSE_TXT = { damage: 'por daño', communication_loss: 'sin comunicación', cascade: 'por cascada' };
export const DEVICE_TXT = { online: 'En línea', offline: 'Sin conexión', recovering: 'Reconectando' };
