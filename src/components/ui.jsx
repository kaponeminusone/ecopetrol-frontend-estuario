import { healthState, LABEL_INFO } from '../data';
import { CAUSE_TXT } from '../api/live';

export const STATE_COLOR = { good: 'var(--good)', watch: 'var(--watch)', warn: 'var(--warn)', crit: 'var(--crit)', none: 'var(--ink-3)' };

// Estado = punto de color + texto (el color nunca va solo).
// Con máquina: riesgo de su repuesto (CALCULADO) o parada simulada.
export function State({ machine, health, down }) {
  const isDown = machine ? !!machine.downSince : down;
  const cause = machine?.live?.cause;
  if (isDown) return <span className="state" title="Parada marcada en la capa de simulación"><i className="dot down" />Parada{cause ? ` ${CAUSE_TXT[cause]}` : ''}</span>;
  if (machine?.live && machine.live.health < 70) {
    const h = Math.round(machine.live.health);
    return <span className="state" title={`Salud ${h} % en la capa de simulación${machine.live.cascade_from ? `, arrastrada por ${machine.live.cascade_from}` : ''}`}><i className={`dot ${h < 45 ? 'crit' : 'warn'}`} />Salud {h} %</span>;
  }
  if (machine) return <span className="state" title={machine.risk.reason}><i className={`dot ${machine.risk.key}`} />{machine.risk.label}</span>;
  const s = healthState(health);
  return <span className="state"><i className={`dot ${s.key}`} />{s.label}</span>;
}

export function Meter({ value, width, color }) {
  const s = healthState(value);
  return (
    <div className="meter" style={width ? { width } : undefined} role="meter" aria-valuenow={value ?? undefined} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${value ?? 0}%`, background: color ?? STATE_COLOR[s.key] }} />
    </div>
  );
}

// Tipo de cifra: OBSERVADO, CALCULADO, PREDICCIÓN, SIMULACIÓN o HIPOTÉTICO
const LABEL_CLASS = { OBSERVADO: 'obs', CALCULADO: 'calc', 'PREDICCIÓN': 'pred', 'SIMULACIÓN': 'sim', 'HIPOTÉTICO': 'hyp' };
export function LabelChip({ label, style }) {
  if (!label) return null;
  return <span className={`lchip ${LABEL_CLASS[label] ?? ''}`} title={LABEL_INFO[label] ?? label} style={style}>{label}</span>;
}

// Metric del backend { value, unit, label, status, note }. value null nunca se pinta como 0.
export const NULL_TXT = { insufficient_data: 'Datos insuficientes', not_available: 'No disponible' };
export function fmtMetric(m, kind) {
  if (!m || m.value == null) return null;
  const v = m.value;
  const k = kind ?? m.unit;
  if (k === 'COP') return cop(v);
  if (k === 'ratio') return pct(v, 1);
  if (k === 'days') return `${num(v, v % 1 ? 1 : 0)} d`;
  if (k === 'months') return `${num(v, 1)} meses`;
  if (k === 'score') return num(v, 0);
  return num(v, v % 1 ? 1 : 0);
}
export function MetricValue({ m, kind, className, empty }) {
  const txt = fmtMetric(m, kind);
  if (txt == null) return <span className={`m-null ${className ?? ''}`} title={m?.note ?? undefined}>{empty ?? NULL_TXT[m?.status] ?? 'No disponible'}</span>;
  return <span className={className} title={m.note ?? undefined}>{txt}</span>;
}

/* ---------- Formatos (es-CO) ---------- */
export function num(v, digits = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  return Number(v).toLocaleString('es-CO', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
export function pct(v, digits = 0) {
  if (v == null) return '—';
  return `${num(v * 100, digits)} %`;
}
// COP completo: $ 2.350.000
export function money(v, digits = 0) {
  if (v == null) return '—';
  return `${v < 0 ? '−' : ''}$ ${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}
// COP abreviado: $ 4.715 M, $ 1,2 mil M
export function cop(v, { sign = false } = {}) {
  if (v == null) return '—';
  const s = v < 0 ? '−' : sign && v > 0 ? '+' : '';
  const a = Math.abs(v);
  if (a >= 1e6) return `${s}$ ${num(a / 1e6, a >= 1e8 ? 0 : 1)} M`;
  if (a >= 1e3) return `${s}$ ${num(a / 1e3, 0)} mil`;
  return `${s}$ ${num(a, 0)}`;
}
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// '2026-03' → 'mar 26'; '2026-03-14' → '14 mar 2026'
export function fmtMonth(ym, long = false) {
  if (!ym) return '—';
  const [y, m] = ym.split('-');
  return long ? `${MONTHS[+m - 1]} ${y}` : `${MONTHS[+m - 1]} ${y.slice(2)}`;
}
export function fmtDate(d) {
  if (!d) return '—';
  if (typeof d === 'string') {
    const [y, m, day] = d.split('-');
    return `${+day} ${MONTHS[+m - 1]} ${y}`;
  }
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

export function ago(d, now) {
  const sec = Math.round((now - d) / 1000);
  if (sec < 60) return `hace ${Math.max(0, sec)} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `hace ${Math.max(1, m)} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.round(h / 24);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

// Abre una sección en otra ventana (pensado para repartir vistas en varias pantallas)
export function openWindow(hash) {
  window.open(`${window.location.pathname}${hash}`, '_blank', 'popup,width=1600,height=950');
}
