import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, X, Pause, Play, PanelRight, Layers, TriangleAlert } from 'lucide-react';
import { isPriority, priorityScore, liveAlert, livePart } from '../data';
import { CAUSE_TXT } from '../api/live';
import { MachineView } from '../three/Models';
import MachineThumb from '../components/MachineThumb';
import MachineInfo from '../components/MachineInfo';
import { State } from '../components/ui';

const ROTATE_EVERY = 6000;   // ms entre giros del carrusel
const IDLE_BEFORE = 8000;    // ms sin actividad antes de girar

/* Orden del carrusel: [izquierda, centro, derecha, ...bandeja]
   Un giro: el primero de la bandeja entra por la izquierda, todo avanza
   hacia la derecha y la máquina de la derecha vuelve al final de la bandeja. */
const step = (o) => (o.length < 4 ? [o[o.length - 1], ...o.slice(0, -1)] : [o[3], o[0], o[1], ...o.slice(4), o[2]]);
const stepBack = (o) => {
  if (o.length < 4) return [...o.slice(1), o[0]];
  const tray = o.slice(3);
  const last = tray.pop();
  return [o[1], o[2], last, o[0], ...tray];
};
// Color de piezas: solo la ligada al repuesto, según su riesgo (o parada simulada). Sin telemetría no hay salud.
// Salud por pieza para el 3D y las miniaturas: parada > salud en vivo (SIMULACIÓN) > riesgo del repuesto (CALCULADO)
export const hmap = (m) => {
  if (m.downSince) return { [livePart(m)]: 20 };
  if (m.live && m.live.health < 70) return { [livePart(m)]: Math.round(m.live.health) };
  return m.risk.key === 'crit' ? { [m.linkedPart]: 30 } : m.risk.key === 'warn' ? { [m.linkedPart]: 60 } : {};
};
const urgency = (m) => priorityScore(m); // menor = más urgente
const short = (m) => (m.downSince ? `parada${m.live?.cause ? ' ' + CAUSE_TXT[m.live.cause] : ''}` : m.live && m.live.health < 70 ? `salud ${Math.round(m.live.health)} %` : m.risk.label.toLowerCase());

export default function Planta({ plant, machines, machineId, setMachineId, go, focus, clock, reorg, alarm, repair }) {
  const byId = useMemo(() => Object.fromEntries(machines.map((m) => [m.id, m])), [machines]);
  const byUrgency = useCallback((ids) => [...ids].sort((a, b) => urgency(byId[a]) - urgency(byId[b])), [byId]);

  // Orden por prioridad: lo más urgente junto al centro y al principio de la bandeja
  const buildOrder = useCallback((centerId) => {
    const ids = machines.map((m) => m.id);
    if (ids.length < 3) return ids;
    const c = byId[centerId] ? centerId : byUrgency(ids)[0];
    const rest = byUrgency(ids.filter((x) => x !== c));
    return [rest[1], c, rest[0], ...rest.slice(2)];
  }, [machines, byId, byUrgency]);

  const [rawOrder, setOrder] = useState(() => buildOrder(machineId));
  const order = rawOrder.length === machines.length && rawOrder.every((id) => byId[id]) ? rawOrder : buildOrder(machineId);
  const [paused, setPaused] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [pinned, setPinned] = useState(() => localStorage.getItem('pinInfo') === '1');
  const [drawer, setDrawer] = useState(false);
  const [prioOpen, setPrioOpen] = useState(false);
  const [cap, setCap] = useState(6);
  const trayRef = useRef();
  const prioRef = useRef();
  const lastActivity = useRef(Date.now());

  const priorities = alarm.priorities;
  const hasPriority = priorities.length > 0;

  // Mantiene la bandeja ordenada por urgencia mientras haya prioridades
  const normalize = useCallback((o) => (hasPriority && o.length > 3 ? [o[0], o[1], o[2], ...byUrgency(o.slice(3))] : o), [hasPriority, byUrgency]);
  const focusIn = useCallback((o, id) => {
    if (o[1] === id || !o.includes(id)) return o;
    const [L, C] = o;
    const left = L === id ? null : L;
    const used = new Set([id, left, C].filter(Boolean));
    const tray = o.filter((x) => !used.has(x));
    return normalize([left ?? tray.shift(), id, C, ...tray]);
  }, [normalize]);

  useEffect(() => { setOrder(buildOrder(machineId)); }, [plant, reorg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (byId[machineId]) setOrder((o) => (o.includes(machineId) ? focusIn(o, machineId) : buildOrder(machineId))); }, [machineId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (order !== rawOrder) setOrder(order); }, [order, rawOrder]);
  useEffect(() => { setOrder((o) => normalize(o)); }, [machines]); // eslint-disable-line react-hooks/exhaustive-deps

  const center = byId[order[1]] ?? byId[order[0]] ?? machines[0];
  const left = order.length > 2 ? byId[order[0]] : null;
  const right = order.length > 2 ? byId[order[2]] : null;

  useEffect(() => { if (center && center.id !== machineId) setMachineId(center.id); }, [center?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem('pinInfo', pinned ? '1' : '0'); }, [pinned]);

  const canRotate = !hasPriority && !paused && !drawer && machines.length > 3;
  useEffect(() => {
    const mark = () => { lastActivity.current = Date.now(); };
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel'];
    evs.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));
    return () => evs.forEach((ev) => window.removeEventListener(ev, mark));
  }, []);
  useEffect(() => {
    if (!canRotate) return;
    const t = setInterval(() => { if (Date.now() - lastActivity.current >= IDLE_BEFORE) setOrder(step); }, ROTATE_EVERY);
    return () => clearInterval(t);
  }, [canRotate]);

  useLayoutEffect(() => {
    const el = trayRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setCap(Math.max(3, Math.floor(e.contentRect.width / 168))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!prioOpen) return;
    const close = (e) => !prioRef.current?.contains(e.target) && setPrioOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [prioOpen]);

  const pick = useCallback((id) => setOrder((o) => focusIn(o, id)), [focusIn]);
  const openDespiece = (id, part) => go({ page: 'maquina', machine: id, part });

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.querySelector('.overlay')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); setOrder((o) => normalize(step(o))); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setOrder((o) => normalize(stepBack(o))); }
      if (e.key.toLowerCase() === 'i') setInfoOpen((v) => !v);
      if (e.key === 'Escape') { setDrawer(false); setPrioOpen(false); if (!pinned) setInfoOpen(false); }
      if (e.key === 'Enter' && document.activeElement === document.body) openDespiece(center.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!center) return null;
  const tray = order.slice(3, 3 + cap).map((id) => byId[id]);
  const hidden = Math.max(0, order.length - 3 - cap);
  const showInfo = pinned || infoOpen;
  const ringing = alarm.unacked.length > 0;

  return (
    <div className="planta">
      <div className="planta-head">
        <div className="who">
          <div className="tag">{center.tag}, {center.material ? `${center.material.code} ${center.material.name.toLowerCase()}, ` : ''}{center.area}</div>
          <h1 className="t-display">{center.name}</h1>
        </div>
        <State machine={center} />
        <div className="end">
          {hasPriority ? (
            <div ref={prioRef} style={{ position: 'relative' }}>
              <button
                className={`prio-alert${ringing ? ' ringing' : ''}`}
                onClick={() => { alarm.acknowledge(ringing ? undefined : priorities[0].id); setPrioOpen(true); }}
                aria-expanded={prioOpen}
                title={ringing ? 'Parada nueva: pulsa para atender' : 'Ver equipos con prioridad'}
              >
                <TriangleAlert size={18} strokeWidth={2.4} />
                {priorities.length} {priorities.length === 1 ? 'equipo' : 'equipos'} con prioridad
                {ringing && <span className="prio-new">nueva</span>}
              </button>
              {prioOpen && (
                <div className="popover" style={{ top: 46, right: 0, width: 340 }}>
                  {priorities.map((p) => (
                    <button key={p.id} className={`pop-item${p.id === center.id ? ' on' : ''}`} onClick={() => { pick(p.id); setPrioOpen(false); }}>
                      <i className={`dot ${p.downSince ? 'down' : liveAlert(p) ? 'warn' : 'crit'}`} />
                      <div>
                        {p.tag}, {p.name}
                        <small>{p.downSince ? `Parada ${p.live?.cause ? CAUSE_TXT[p.live.cause] : ''} (simulación)` : liveAlert(p) ? `Salud ${Math.round(p.live.health)} % (simulación)` : `${p.material?.code ?? ''}: ${p.risk.reason}`}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <button className="chip-status" onClick={() => setPaused((v) => !v)} title={paused ? 'Reanudar' : 'Pausar'}>
              {paused ? <Play size={13} /> : <Pause size={13} />}
              <b>{paused ? 'Rotación en pausa' : 'Rotación automática'}</b>
            </button>
          )}
          <button className={`icon-btn${showInfo ? ' on' : ''}`} onClick={() => (pinned ? setPinned(false) : setInfoOpen((v) => !v))} title="Ficha de la máquina (I)">
            <PanelRight size={17} />
          </button>
          <button className="btn" onClick={() => openDespiece(center.id)}><Layers size={15} /> Despiece</button>
        </div>
      </div>

      <div className={`stage-wrap${pinned ? ' pinned' : ''}`}>
        <div className="stage">
          <div className="slot" onClick={() => left && pick(left.id)} title={left ? `Ver ${left.name}` : undefined}>
            {left && (
              <>
                <div className="view-box"><MachineView className="view" type={left.type} id={left.id} health={hmap(left)} liveShadow={false} /></div>
                <div className="slot-label"><b>{left.tag}</b>{left.name}</div>
              </>
            )}
          </div>
          <div className="slot center">
            <div className="view-box">
              <MachineView
                className="view"
                type={center.type}
                id={center.id}
                health={hmap(center)}
                names={Object.fromEntries(center.components.map((c) => [c.id, c.name]))}
                interactive
                labels
                parts={center.components}
                labelPad={195}
                onSelect={(p) => openDespiece(center.id, p)}
                margin={1.04}
              />
            </div>
          </div>
          <div className="slot" onClick={() => right && pick(right.id)} title={right ? `Ver ${right.name}` : undefined}>
            {right && (
              <>
                <div className="view-box"><MachineView className="view" type={right.type} id={right.id} health={hmap(right)} liveShadow={false} /></div>
                <div className="slot-label"><b>{right.tag}</b>{right.name}</div>
              </>
            )}
          </div>
          <button className="stage-nav l" onClick={() => setOrder((o) => normalize(stepBack(o)))} aria-label="Anterior"><ChevronLeft size={22} /></button>
          {(!showInfo || pinned) && <button className="stage-nav r" onClick={() => setOrder((o) => normalize(step(o)))} aria-label="Siguiente"><ChevronRight size={22} /></button>}
        </div>

        {showInfo && (
          <MachineInfo
            key={center.id}
            className={pinned ? 'docked' : 'floating'}
            machine={center}
            go={go}
            clock={clock}
            pinned={pinned}
            onPin={() => { setPinned((v) => !v); setInfoOpen(true); }}
            onClose={pinned ? undefined : () => setInfoOpen(false)}
            onRepair={repair}
          />
        )}
      </div>

      <div className="tray">
        <div className="tray-items" ref={trayRef} style={tray.length < cap ? { gridTemplateColumns: `repeat(${tray.length}, 168px)`, justifyContent: 'center' } : { gridTemplateColumns: `repeat(${cap}, minmax(0, 1fr))` }}>
          {tray.map((m) => {
            const prio = isPriority(m);
            return (
              <button key={m.id} className={`tray-item enter${prio ? ' prio' : ''}`} onClick={() => pick(m.id)} onDoubleClick={() => openDespiece(m.id)} title={`${m.tag} ${m.name}. Doble clic para el despiece`}>
                <div className="view-box"><MachineThumb type={m.type} health={hmap(m)} /></div>
                <div className="name">{m.name}</div>
                <div className="sub">
                  {prio ? <TriangleAlert size={12} className="blink" style={{ color: 'var(--crit)' }} /> : <i className={`dot ${m.risk.key}`} />}
                  {m.tag}, {short(m)}
                </div>
              </button>
            );
          })}
        </div>
        <button className="tray-more" onClick={() => setDrawer(true)} title="Ver todas las máquinas">
          <span className="grid-ico"><LayoutGrid size={18} /></span>
          {hidden ? `${hidden} más` : 'Ver todas'}
        </button>
      </div>

      {drawer && <MachineDrawer machines={machines} center={center.id} onPick={(id) => { pick(id); setDrawer(false); }} onOpen={openDespiece} onClose={() => setDrawer(false)} />}
    </div>
  );
}

function MachineDrawer({ machines, center, onPick, onOpen, onClose }) {
  const attention = machines.filter((m) => isPriority(m) || m.risk.key === 'warn').sort((a, b) => urgency(a) - urgency(b));
  const rest = machines.filter((m) => !attention.includes(m));

  const item = (m) => (
    <button key={m.id} className="drawer-item" onClick={() => onPick(m.id)} onDoubleClick={() => onOpen(m.id)} style={m.id === center ? { background: 'rgba(255,255,255,.7)' } : undefined}>
      <div className="view-box"><MachineThumb type={m.type} health={hmap(m)} /></div>
      <div className="name">{m.name}</div>
      <div className="sub"><i className={`dot ${m.downSince ? 'down' : m.risk.key}`} />{m.tag}, {short(m)}</div>
    </button>
  );

  return (
    <div className="drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer-head">
        <h2 className="t-title">Todos los equipos</h2>
        <span className="t-sub">{machines.length} en este grupo</span>
        <div className="end"><button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button></div>
      </div>
      <div className="drawer-body">
        <div className="drawer-grid">
          {attention.length > 0 && <div className="drawer-group">Requieren atención</div>}
          {attention.map(item)}
          <div className="drawer-group">Sin acción urgente</div>
          {rest.map(item)}
        </div>
      </div>
    </div>
  );
}
