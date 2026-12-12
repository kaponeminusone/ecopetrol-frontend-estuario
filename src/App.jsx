import { Component, useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { Search, ChevronDown, Check, Menu as MenuIcon, ArrowUpRight, Factory, Cog, Package, ClipboardList, LayoutDashboard, Zap, TriangleAlert, Truck } from 'lucide-react';
import { PLANTS, MACHINES, ALL_MACHINES, isPriority, priorityScore, shiftOf, simulateFailure, repairMachine, applyLive, livePart, unitById, RUN, DATA_END } from './data';
import { fmtMonth } from './components/ui';
import { startLive, subscribeLive, LIVE, damage, repairLive, DEVICE_TXT } from './api/live';
import { RefineryMap, RefineryMapModal, ExpandMapButton, prefetchRefineryMap } from './components/RefineryMap';
import CommandPalette from './components/CommandPalette';
import { openWindow } from './components/ui';
import { SceneCanvas } from './three/Models';
import Planta from './pages/Planta';
import LoadingScreen, { shouldShowIntro } from './components/LoadingScreen';

const Maquina = lazy(() => import('./pages/Maquina'));
const Inventario = lazy(() => import('./pages/Inventario'));
const Historial = lazy(() => import('./pages/Historial'));
const Dashboards = lazy(() => import('./pages/Dashboards'));
const Proveedores = lazy(() => import('./pages/Proveedores'));

export const NAV = [
  { page: 'planta', label: 'Planta', hint: 'Equipos en 3D y riesgo de repuesto', icon: Factory, key: '1' },
  { page: 'maquina', label: 'Máquina', hint: 'Despiece, repuesto y mantenimiento', icon: Cog, key: '2' },
  { page: 'inventario', label: 'Inventario', hint: 'Materiales, stock y compras sugeridas', icon: Package, key: '3' },
  { page: 'historial', label: 'Registro', hint: 'Planes de mantenimiento y órdenes de compra', icon: ClipboardList, key: '4' },
  { page: 'dashboards', label: 'Dashboards', hint: 'Capital, servicio, políticas P0/P1/P2 y modelo', icon: LayoutDashboard, key: '5' },
  { page: 'proveedores', label: 'Proveedores', hint: 'Plazos, cumplimiento y puntuación', icon: Truck, key: '6' },
];
const PAGES = NAV.map((n) => n.page);

// Si una sección falla, muestra qué pasó y cómo seguir en lugar de una pantalla vacía
class SectionBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.page !== this.props.page && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page" style={{ alignItems: 'flex-start', justifyContent: 'center', padding: 48 }}>
        <h1 className="t-title">Esta sección no se pudo mostrar</h1>
        <p className="t-sub" style={{ margin: 0 }}>{String(this.state.error.message)}</p>
        <button className="btn green" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    );
  }
}

// Una alarma se identifica por máquina + motivo: si la misma máquina vuelve a fallar, suena otra vez
export const alarmKey = (m) => `${m.id}@${m.downSince ? m.downSince.getTime() : 'r' + m.risk.key}`;

// Pitido doble con Web Audio. El navegador sólo deja sonar tras un primer gesto del usuario.
function useAlarmSound(active) {
  const ctxRef = useRef();
  useEffect(() => {
    const unlock = () => {
      try {
        if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
        ctxRef.current.resume?.();
      } catch { /* sin audio */ }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);
  useEffect(() => {
    if (!active) return;
    const beep = () => {
      const ctx = ctxRef.current;
      if (!ctx || ctx.state !== 'running') return;
      [0, 0.24].forEach((off) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = 880;
        const t = ctx.currentTime + off;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.2);
      });
    };
    beep();
    const t = setInterval(beep, 1800);
    return () => clearInterval(t);
  }, [active]);
}

function parseHash() {
  // Sin hash (o con uno desconocido) se abre el dashboard
  const [, page = 'dashboards', param] = window.location.hash.split('/');
  return { page: PAGES.includes(page) ? page : 'dashboards', param: param ? decodeURIComponent(param) : null };
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  return [open, setOpen, ref];
}

function PlantSelect({ plant, setPlant }) {
  const [open, setOpen, ref] = usePopover();
  const [hover, setHover] = useState(null);     // planta que se previsualiza en el mapa
  const [full, setFull] = useState(false);      // mapa completo
  const p = PLANTS.find((x) => x.id === plant);
  const mapPlants = PLANTS.map((x) => ({ ...x, alert: MACHINES[x.id].some(isPriority) }));
  const shown = PLANTS.find((x) => x.id === (hover ?? plant));
  const pick = (id) => { setPlant(id); setOpen(false); setHover(null); };
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="pill-select" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {p.name} <ChevronDown size={15} style={{ color: 'var(--ink-2)' }} />
      </button>
      {open && (
        <div className="popover plant-pop" style={{ top: 44, left: 0 }}>
          <div className="list" role="listbox" onMouseLeave={() => setHover(null)}>
            {PLANTS.map((x) => {
              const n = MACHINES[x.id].filter(isPriority).length;
              return (
                <button key={x.id} className={`pop-item${x.id === plant ? ' on' : ''}`} onClick={() => pick(x.id)}
                  onMouseEnter={() => setHover(x.id)} onFocus={() => setHover(x.id)} role="option" aria-selected={x.id === plant}>
                  <div>{x.name}<small>{x.city}, {MACHINES[x.id].length} equipos{n ? `, ${n} con prioridad` : ''}</small></div>
                  <span className="end">{x.id === plant && <Check size={16} style={{ color: 'var(--ink)' }} />}</span>
                </button>
              );
            })}
          </div>
          <div className="map-col">
            <div className="map-head"><b>{shown.name}</b><span>{unitById(shown.site)?.name}</span></div>
            <RefineryMap plants={mapPlants} selected={plant} focus={hover ?? plant} onHover={setHover} onPick={pick} zoom={1.7} />
            <div className="map-foot">
              <span>Refinería de Cartagena</span>
              <ExpandMapButton onClick={() => { setFull(true); setOpen(false); }} />
            </div>
          </div>
        </div>
      )}
      {full && <RefineryMapModal plants={mapPlants} selected={plant} onPick={setPlant} onClose={() => setFull(false)} />}
    </div>
  );
}

function MainMenu({ page, go, onSimulate }) {
  const [open, setOpen, ref] = usePopover();
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn green" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <MenuIcon size={16} /> Menú
      </button>
      {open && (
        <div className="popover" style={{ top: 44, right: 0, width: 330 }}>
          {NAV.map((n) => {
            const Icon = n.icon;
            return (
              <div key={n.page} className={`pop-item${page === n.page ? ' on' : ''}`} role="button" tabIndex={0}
                onClick={() => { go({ page: n.page }); setOpen(false); }}
                onKeyDown={(e) => e.key === 'Enter' && (go({ page: n.page }), setOpen(false))}>
                <Icon size={18} style={{ color: 'var(--ink-2)' }} />
                <div>{n.label}<small>{n.hint}</small></div>
                <span className="end">
                  <span className="kbd">{n.key}</span>
                  <button className="ext" onClick={(e) => { e.stopPropagation(); openWindow(`#/${n.page}`); setOpen(false); }} title="Abrir en otra ventana">
                    <ArrowUpRight size={15} />
                  </button>
                </span>
              </div>
            );
          })}
          <div className="pop-sep" />
          <button className="pop-item" onClick={() => { onSimulate(); setOpen(false); }}>
            <Zap size={18} style={{ color: 'var(--ink-2)' }} />
            <div>Simular una parada<small>Capa de simulación: no cambia el modelo ni los KPIs</small></div>
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const rootRef = useRef();
  const initial = parseHash();
  const [page, setPage] = useState(initial.page);
  const [plant, setPlant] = useState(() => (initial.page === 'maquina' && initial.param ? ALL_MACHINES.find((m) => m.id === initial.param)?.plant : null) ?? 'A');
  const [machineId, setMachineId] = useState(() => {
    if (initial.page === 'maquina' && initial.param) return initial.param;
    return [...MACHINES.A].sort((a, b) => priorityScore(a) - priorityScore(b))[0].id;
  });
  const [focus, setFocus] = useState({ spare: initial.page === 'inventario' ? initial.param : null, wo: initial.page === 'historial' ? initial.param : null, supplier: initial.page === 'proveedores' ? initial.param : null, part: null });
  const [palette, setPalette] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [tick, setTick] = useState(0);          // fuerza recálculo tras simular una falla
  const [reorg, setReorg] = useState(0);        // pide a Planta reordenar por prioridad
  const [ack, setAck] = useState(() => new Set(JSON.parse(localStorage.getItem('ackAlarms') || '[]')));
  const [intro, setIntro] = useState(shouldShowIntro);  // pantalla de carga: una vez por sesión
  const [gl, setGl] = useState(null);

  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setClock(new Date()), 1000);
    prefetchRefineryMap();   // el selector de planta abre con el mapa ya descargado
    return () => clearInterval(t);
  }, []);

  const go = useCallback((o) => {
    if (o.plant) setPlant(o.plant);
    if (o.machine) setMachineId(o.machine);
    setFocus((f) => ({
      spare: o.spare ?? (o.page === 'inventario' ? null : f.spare),
      wo: o.wo ?? (o.page === 'historial' ? null : f.wo),
      supplier: o.supplier ?? (o.page === 'proveedores' ? null : f.supplier),
      part: o.part ?? null,
      filter: o.filter ?? null,
    }));
    if (o.page) setPage(o.page);
  }, []);

  // Cambios del hash hechos fuera de la app (URL editada, enlace pegado): replaceState propio no dispara este evento
  useEffect(() => {
    const onHash = () => {
      const { page: p, param } = parseHash();
      go({ page: p, machine: p === 'maquina' ? param ?? undefined : undefined, spare: p === 'inventario' ? param : undefined, wo: p === 'historial' ? param : undefined, supplier: p === 'proveedores' ? param : undefined });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [go]);

  const changePlant = (p) => {
    setPlant(p);
    setMachineId([...MACHINES[p]].sort((a, b) => priorityScore(a) - priorityScore(b))[0].id);
  };

  useEffect(() => {
    const param = page === 'maquina' ? machineId : page === 'inventario' ? focus.spare : page === 'historial' ? focus.wo : page === 'proveedores' ? focus.supplier : null;
    const h = `#/${page}${param ? '/' + encodeURIComponent(param) : ''}`;
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [page, machineId, focus]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); return; }
      if (e.key === '/' && !typing) { e.preventDefault(); setPalette(true); return; }
      if (typing || palette || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = NAV.find((x) => x.key === e.key);
      if (n) go({ page: n.page });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, palette]);

  const machines = useMemo(() => [...MACHINES[plant]], [plant, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const priorities = useMemo(() => ALL_MACHINES.filter(isPriority).sort((a, b) => priorityScore(a) - priorityScore(b)), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Suena solo una parada (simulada o en vivo); el riesgo de repuesto se ve pero no hace ruido
  const unacked = priorities.filter((m) => m.downSince && !ack.has(alarmKey(m)));
  useAlarmSound(unacked.length > 0);

  // Atender: silencia, guarda como vistas y reordena con la más urgente en el centro
  const acknowledge = useCallback((focusId) => {
    const target = ALL_MACHINES.find((m) => m.id === focusId) ?? unacked[0] ?? priorities[0];
    setAck((prev) => {
      const next = new Set(prev);
      priorities.forEach((m) => next.add(alarmKey(m)));
      localStorage.setItem('ackAlarms', JSON.stringify([...next]));
      return next;
    });
    if (target) { setPlant(target.plant); setMachineId(target.id); }
    setPage('planta');
    setReorg((r) => r + 1);
  }, [unacked, priorities]);

  // Capa en vivo del backend: cada cambio (teléfono, ESP32, perro guardián) llega por consulta larga
  useEffect(() => {
    startLive();
    return subscribeLive((live) => { applyLive(live); setTick((t) => t + 1); });
  }, []);
  const liveOn = LIVE.status === 'online';

  // Con capa en vivo la parada se pide al backend (consume repuesto y arrastra la cascada); si no, simulación local
  const simulate = () => {
    const healthy = MACHINES[plant].filter((m) => !isPriority(m));
    if (!healthy.length) return;
    const m = healthy[Math.floor(Math.random() * healthy.length)];
    if (liveOn) { damage(m.id, { stop: true, component: livePart(m) }).catch(() => {}); return; }
    simulateFailure(m.id, new Date());
    setTick((t) => t + 1);
  };
  const repair = useCallback((id) => {
    if (LIVE.status === 'online') { repairLive(id).catch(() => {}); return; }
    repairMachine(id);
    setTick((t) => t + 1);
  }, []);
  const devices = LIVE.snapshot?.devices ?? [];
  const devDown = devices.filter((d) => d.status !== 'online').length;
  const machine = useMemo(() => ALL_MACHINES.find((m) => m.id === machineId) ?? ALL_MACHINES[0], [machineId]);
  const props = { plant, machines, machine, machineId, setMachineId, go, focus, clock, tick, reorg, repair, alarm: { priorities: priorities.filter((m) => m.plant === plant), unacked: unacked.filter((m) => m.plant === plant), acknowledge } };

  return (
    <div ref={rootRef} style={{ height: '100%' }}>
      <div className="app">
        <header className="header">
          <PlantSelect plant={plant} setPlant={changePlant} />
          <div className="clock" title="Fecha y hora de planta">
            <b className="num">{clock.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b>
            <span>{clock.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}, turno {shiftOf(clock).name}</span>
          </div>
          <span className="run-badge" title={`Corrida ${RUN}. Datos del Excel del reto hasta ${fmtMonth(DATA_END, true)}; compras sugeridas al 1 dic 2026.`}>
            Datos al cierre de {fmtMonth(DATA_END, true)}
          </span>
          <div className="spacer" />
          {LIVE.status !== 'unavailable' && (
            <span className={`live-pill ${LIVE.status}${devDown ? ' dev-down' : ''}`}
              title={liveOn
                ? `Capa en vivo (SIMULACIÓN) conectada. ${devices.length ? devices.map((d) => `${d.device_id} → ${d.asset_id}: ${DEVICE_TXT[d.status].toLowerCase()}`).join('; ') : 'Sin dispositivos.'} Control desde el teléfono en #/control.`
                : LIVE.status === 'offline' ? 'Sin conexión con la capa en vivo; se reintenta solo' : 'Conectando con la capa en vivo'}>
              <i />{liveOn ? (devices.length ? `${devices.length - devDown}/${devices.length} ESP32` : 'En vivo') : LIVE.status === 'offline' ? 'Sin conexión' : 'Conectando'}
            </span>
          )}
          {unacked.length > 0 && page !== 'planta' && (
            <button className="alarm-mini" onClick={() => acknowledge()} title="Hay paradas sin atender">
              <TriangleAlert size={16} /> {unacked.length} sin atender
            </button>
          )}
          <button className="icon-btn" onClick={() => setPalette(true)} title="Buscar (Ctrl K)"><Search size={18} /></button>
          <MainMenu page={page} go={go} onSimulate={simulate} />
        </header>
        <SectionBoundary page={page}>
        <Suspense fallback={<div className="page" />}>
          {page === 'planta' && <Planta {...props} />}
          {page === 'maquina' && <Maquina {...props} />}
          {page === 'inventario' && <Inventario {...props} />}
          {page === 'historial' && <Historial {...props} />}
          {page === 'dashboards' && <Dashboards {...props} />}
          {page === 'proveedores' && <Proveedores {...props} />}
        </Suspense>
        </SectionBoundary>
        {palette && <CommandPalette onClose={() => setPalette(false)} onGo={go} />}
      </div>
      <SceneCanvas eventSource={rootRef} onCreated={(state) => setGl(state.gl)} />
      {intro && <LoadingScreen gl={gl} onDone={() => setIntro(false)} />}
    </div>
  );
}
