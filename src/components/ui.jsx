import { healthState } from '../data';

export const STATE_COLOR = { good: 'var(--good)', watch: 'var(--watch)', warn: 'var(--warn)', crit: 'var(--crit)' };

// Estado = punto de color + texto (el color nunca va solo)
export function State({ machine, health, down }) {
  const h = machine ? machine.health : health;
  const isDown = machine ? !!machine.downSince : down;
  if (isDown) return <span className="state"><i className="dot down" />Parada</span>;
  const s = healthState(h);
  return <span className="state"><i className={`dot ${s.key}`} />{s.label}</span>;
}

export function Meter({ value, width }) {
  const s = healthState(value);
  return (
    <div className="meter" style={width ? { width } : undefined} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${value}%`, background: STATE_COLOR[s.key] }} />
    </div>
  );
}

export function Avatar({ person, size = 22 }) {
  if (!person) return null;
  return (
    <span className="av-sm" style={{ background: person.color, width: size, height: size, borderRadius: size / 2 }} title={person.name}>
      {person.initials}
    </span>
  );
}

export function money(v, digits = 0) {
  return `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}
export function fmtDate(d) {
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function ago(d, now) {
  const m = Math.round((now - d) / 60000);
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
