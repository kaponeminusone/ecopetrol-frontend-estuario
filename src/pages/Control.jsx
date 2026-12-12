// #/control: mando de la simulación para el teléfono. Daña, para y repara equipos en la capa en vivo
// del backend (SIMULACIÓN); la planta los ve en < 2 s por la consulta larga. Sin 3D: carga ligera.
import { useMemo, useState } from 'react';
import { Wrench, Octagon, RotateCcw, Radio, ChevronRight, ChevronDown, ArrowLeft } from 'lucide-react';
import { PLANTS, ALL_MACHINES, MACHINE_TYPES, ACTION_TXT } from '../data';
import { useLive, damage, repairLive, resetLive, CAUSE_TXT, DEVICE_TXT, serverDate } from '../api/live';
import { LabelChip, num } from '../components/ui';

const STATUS_TXT = { running: 'En marcha', degraded: 'Degradada', stopped: 'Parada' };
const dotOf = (a) => (!a ? 'none' : a.status === 'stopped' ? 'down' : a.health < 45 ? 'crit' : a.health < 70 ? 'warn' : 'good');

function AssetCard({ m, a, open, onToggle, busy, run }) {
  const parts = MACHINE_TYPES[m.type].parts;
  const [part, setPart] = useState(a?.component ?? m.linkedPart);
  const [health, setHealth] = useState(Math.round(a?.own_health ?? 100));
  const sp = a?.spare;
  return (
    <li className={`ctl-card${open ? ' open' : ''}`}>
      <button className="ctl-row" onClick={onToggle} aria-expanded={open}>
        <i className={`dot ${dotOf(a)}`} />
        <span className="ctl-name"><b>{m.tag}</b> {m.name}</span>
        <span className="ctl-state">
          {a ? (a.status === 'stopped' ? `Parada ${CAUSE_TXT[a.cause] ?? ''}` : `${Math.round(a.health)} %`) : '—'}
        </span>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open && a && (
        <div className="ctl-body">
          <label className="ctl-field">
            <span>Pieza</span>
            <select value={part} onChange={(e) => setPart(e.target.value)}>
              {parts.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === m.linkedPart ? ` (${m.material?.code ?? 'repuesto'})` : ''}</option>)}
            </select>
          </label>
          <label className="ctl-field">
            <span>Salud propia <b>{health} %</b></span>
            <input type="range" min="0" max="100" step="5" value={health} onChange={(e) => setHealth(+e.target.value)} aria-label="Salud propia" />
          </label>
          <div className="ctl-actions">
            <button className="btn" disabled={busy} onClick={() => run(() => damage(m.id, { health, component: part }))}>Aplicar salud</button>
            <button className="btn danger" disabled={busy || (a.status === 'stopped' && a.cause === 'damage')} onClick={() => run(() => damage(m.id, { stop: true, component: part }))}>
              <Octagon size={15} /> Parar por daño
            </button>
            <button className="btn green" disabled={busy || (a.status !== 'stopped' && a.own_health >= 100)} onClick={() => run(() => repairLive(m.id))}>
              <Wrench size={15} /> Reparar
            </button>
          </div>
          {a.cause === 'cascade' && <p className="ctl-hint">Parada arrastrada por {a.cascade_from} (grafo HIPOTÉTICO): repara ese equipo.</p>}
          {a.cause === 'communication_loss' && <p className="ctl-hint">El dispositivo {a.device_id} no envía latidos.</p>}
          {a.cascade_from && a.status !== 'stopped' && <p className="ctl-hint">Salud reducida por {a.cascade_from} (grafo HIPOTÉTICO).</p>}
          {sp && (
            <dl className="ctl-spare">
              <div><dt>{sp.material_id}</dt><dd>{sp.stock != null ? `${num(sp.stock)} ${sp.unit} en bodega` : 'Stock sin datos'}{sp.consumed ? `, ${num(sp.consumed)} consumido` : ''}</dd></div>
              <div><dt>Acción</dt><dd>{ACTION_TXT[sp.action] ?? sp.action ?? '—'}{sp.suggested_qty && sp.action !== 'none' ? ` ${num(sp.suggested_qty)}` : ''}{sp.action !== sp.batch_action ? ` (antes ${(ACTION_TXT[sp.batch_action] ?? '—').toLowerCase()})` : ''}</dd></div>
              {sp.eta_days != null && <div><dt>Repuesto</dt><dd>{sp.eta_days === 0 ? 'De bodega, ya' : `En ${num(sp.eta_days)} d`}{sp.fallback && sp.eta_days > 0 ? `; ${sp.fallback.supplier_id} en ${num(sp.fallback.lead_time_p50_days)} d (HIPOTÉTICO)` : ''}</dd></div>}
            </dl>
          )}
        </div>
      )}
    </li>
  );
}

export default function Control() {
  const live = useLive();
  const [plant, setPlant] = useState('A');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const snap = live.snapshot;
  const machines = useMemo(() => ALL_MACHINES.filter((m) => m.plant === plant), [plant]);
  const counts = useMemo(() => Object.fromEntries(PLANTS.map((p) => [p.id, ALL_MACHINES.filter((m) => m.plant === p.id && live.byId.get(m.id)?.status === 'stopped').length])), [live.snapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    setBusy(true);
    setErr(null);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="control">
      <header className="ctl-head">
        <a className="icon-btn" href="#/planta" title="Ir a la planta"><ArrowLeft size={18} /></a>
        <div>
          <h1>Control de simulación</h1>
          <span className={`live-pill ${live.status}`}><i />{live.status === 'online' ? `En vivo, v${snap?.version}` : live.status === 'unavailable' ? 'Backend sin capa en vivo' : live.status === 'offline' ? 'Sin conexión' : 'Conectando'}</span>
        </div>
        <LabelChip label="SIMULACIÓN" />
      </header>
      <p className="ctl-note">Lo que se haga aquí no cambia P0/P1/P2 ni los KPIs. Parar por daño consume una unidad del repuesto del equipo y recalcula su acción con los s/S de P2.</p>
      {err && <p className="ctl-err" role="alert">{err}</p>}

      <nav className="ctl-tabs">
        {PLANTS.map((p) => (
          <button key={p.id} className={plant === p.id ? 'on' : ''} onClick={() => { setPlant(p.id); setOpen(null); }}>
            {p.name}{counts[p.id] ? <span className="ctl-badge">{counts[p.id]}</span> : null}
          </button>
        ))}
      </nav>

      <ul className="ctl-list">
        {machines.map((m) => (
          <AssetCard key={m.id} m={m} a={live.byId.get(m.id)} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} busy={busy || live.status !== 'online'} run={run} />
        ))}
      </ul>

      <section className="ctl-sec">
        <h2><Radio size={15} /> Dispositivos</h2>
        {snap?.devices.length ? (
          <ul className="ctl-dev">
            {snap.devices.map((d) => (
              <li key={d.device_id}>
                <i className={`dot ${d.status === 'online' ? 'good' : d.status === 'recovering' ? 'warn' : 'down'}`} />
                <b>{d.device_id}</b> → {d.asset_id}
                <span>{DEVICE_TXT[d.status]}{d.rssi != null ? `, ${num(d.rssi)} dBm` : ''}, visto {serverDate(d.last_seen_ms)?.toLocaleTimeString('es-ES')}</span>
              </li>
            ))}
          </ul>
        ) : <p className="ctl-hint">Ninguna ESP32 ha enviado latidos. Sin latido por {num((snap?.offline_after_ms ?? 6000) / 1000)} s, su equipo se para por pérdida de comunicación.</p>}
      </section>

      <section className="ctl-sec">
        <h2>Últimos eventos</h2>
        <ul className="ctl-events">
          {[...(snap?.events ?? [])].reverse().slice(0, 10).map((e) => (
            <li key={e.seq}><time>{serverDate(e.at_ms)?.toLocaleTimeString('es-ES')}</time>{e.message}</li>
          ))}
        </ul>
      </section>

      <button className="btn ctl-reset" disabled={busy || live.status !== 'online'} onClick={() => { if (window.confirm('¿Volver la simulación al estado inicial? Se repone el stock del cierre y todos los equipos quedan en marcha.')) run(resetLive); }}>
        <RotateCcw size={15} /> Reiniciar simulación
      </button>
      <p className="ctl-foot">{STATUS_TXT.running}, degradada bajo {snap?.degraded_below ?? 70} %, alerta en planta bajo {snap?.alert_below ?? 50} %.</p>
    </div>
  );
}
