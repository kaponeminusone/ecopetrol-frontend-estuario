import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layers, PanelRight, Undo2, ArrowLeft, ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { MACHINE_TYPES, findMachine, healthState } from '../data';
import { MachineView, SIDE_VIEW } from '../three/Models';
import MachineInfo from '../components/MachineInfo';
import { State, money, STATE_COLOR } from '../components/ui';
import Info from '../components/Info';

const RISK_STROKE = { high: '#ff3b30', med: '#ff9500', low: '#c7c7cc' };
const RISK_TXT = { high: 'Riesgo alto', med: 'Riesgo medio', low: 'Riesgo bajo' };
const RISK_W = { high: 1, med: 0.5, low: 0.2 };
const ROOT_FILL = { good: '#34c759', watch: '#e6b800', warn: '#ff9500', crit: '#ff3b30' };

// Aplana la cascada en nodos con profundidad y padre
function flatten(origin) {
  const nodes = [{ id: origin.id, depth: 0, parent: null, risk: null, why: null }];
  const walk = (items, depth, parent) => items.forEach((n) => {
    nodes.push({ id: n.machine, depth, parent, risk: n.risk, why: n.why });
    walk(n.children, depth + 1, n.machine);
  });
  walk(origin.cascade, 1, origin.id);
  return nodes;
}

function useSize(ref) {
  const [s, setS] = useState({ w: 600, h: 220 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setS({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return s;
}

function CascadeMap({ origin, focusId, onPick }) {
  const box = useRef();
  const { w, h } = useSize(box);
  const nodes = useMemo(() => flatten(origin), [origin]);
  const NW = 196, NH = 54;
  const layout = useMemo(() => {
    const maxD = Math.max(...nodes.map((n) => n.depth));
    const colW = maxD ? Math.max(NW + 40, (w - NW - 8) / maxD) : 0;
    // hojas en orden de recorrido → reparto vertical
    const kids = (id) => nodes.filter((n) => n.parent === id);
    const leaves = nodes.filter((n) => !kids(n.id).length);
    const pos = {};
    const usableH = Math.max(NH, h - NH - 8);
    leaves.forEach((n, i) => { pos[n.id] = { y: 4 + (leaves.length === 1 ? usableH / 2 : (i / (leaves.length - 1)) * usableH) }; });
    const setY = (n) => {
      if (pos[n.id]) return pos[n.id].y;
      const ys = kids(n.id).map(setY);
      pos[n.id] = { y: ys.reduce((a, b) => a + b, 0) / ys.length };
      return pos[n.id].y;
    };
    setY(nodes[0]);
    nodes.forEach((n) => { pos[n.id].x = 4 + n.depth * colW; });
    return pos;
  }, [nodes, w, h]);

  return (
    <div ref={box} style={{ flex: 1, minHeight: 0, position: 'relative' }}>
      <svg width={w} height={h} role="img" aria-label={`Cascada de ${origin.tag}`}>
        {nodes.slice(1).map((n) => {
          const a = layout[n.parent], b = layout[n.id];
          const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
          return <path key={`e-${n.id}`} className="c-edge" d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} stroke={RISK_STROKE[n.risk]} />;
        })}
        {nodes.map((n) => {
          const m = findMachine(n.id);
          const p = layout[n.id];
          const on = n.id === focusId;
          const sub = n.depth === 0 ? `Origen, salud ${m.worst.health}%` : `${RISK_TXT[n.risk]}, ${money(m.lossPerHour * RISK_W[n.risk])}/h`;
          return (
            <g key={n.id} className={`c-node${on ? ' on' : ''}`} transform={`translate(${p.x},${p.y})`} onClick={() => onPick(n.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(n.id)}>
              <title>{n.why ? `${m.name}: ${n.why}` : m.name}</title>
              <rect className="bg" width={NW} height={NH} rx={16} />
              <circle cx={16} cy={NH / 2} r={4} fill={n.depth === 0 ? ROOT_FILL[healthState(m.worst.health).key] : RISK_STROKE[n.risk]} />
              <text className="t1" x={28} y={23}>{m.tag} <tspan style={{ fontWeight: 450 }}>{m.name.length > 17 ? m.name.slice(0, 16) + '…' : m.name}</tspan></text>
              <text className="t2" x={28} y={40}>{sub}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Maquina({ machine: origin, go, focus, clock }) {
  const [focusId, setFocusId] = useState(origin.id);
  const [part, setPart] = useState(focus.part);
  const [explode, setExplode] = useState(0);
  const [pinned, setPinned] = useState(() => localStorage.getItem('pinMachine') !== '0');
  const [expanded, setExpanded] = useState(false);
  const [cascadeOpen, setCascadeOpen] = useState(true);

  useEffect(() => { setFocusId(origin.id); }, [origin.id]);
  useEffect(() => { setPart(focusId === origin.id ? focus.part : null); }, [focusId, origin.id, focus.part]);
  useEffect(() => { localStorage.setItem('pinMachine', pinned ? '1' : '0'); }, [pinned]);
  useEffect(() => {
    setExplode(0);
    const t = setTimeout(() => setExplode(0.85), 400);
    return () => clearTimeout(t);
  }, [focusId]);
  // Esc: deshace el despiece y vuelve a la vista de planta
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape' && !document.querySelector('.overlay, .info-pop')) go({ page: 'planta', machine: origin.id });
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [go, origin.id]);

  const toggleExpand = () => {
    setExpanded((v) => {
      setCascadeOpen(v); // al ampliar se contrae la cascada; al reducir vuelve a abrirse
      return !v;
    });
  };

  const m = findMachine(focusId) ?? origin;
  const nodes = useMemo(() => flatten(origin), [origin]);
  const node = nodes.find((n) => n.id === focusId);
  const context = focusId !== origin.id && node ? { origin, risk: node.risk, why: node.why } : null;
  const affected = nodes.slice(1);
  const totalRate = affected.reduce((s, n) => s + findMachine(n.id).lossPerHour * RISK_W[n.risk], 0);
  const rows = Math.min(7, m.components.length); // hasta 7 por columna; más piezas abren otra columna a la derecha

  return (
    <div className={`machine${pinned ? '' : ' unpinned'}${expanded && pinned ? ' expanded' : ''}`}>
      <div className={`machine-left${cascadeOpen ? '' : ' cascade-closed'}`}>
        <div className="head">
          <button className="btn ghost back" onClick={() => go({ page: 'planta', machine: origin.id })} title="Volver a la planta (Esc)">
            <ArrowLeft size={16} /> Planta
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="t-label" style={{ marginBottom: 4 }}>
              {context ? <>Afectada por {origin.tag}. </> : null}{m.tag}, {MACHINE_TYPES[m.type].label.toLowerCase()}, {m.area}
            </div>
            <h1 className="t-display">{m.name}</h1>
          </div>
          <State machine={m} />
          <div className="end">
            {context && <button className="btn" onClick={() => setFocusId(origin.id)}><Undo2 size={15} /> Volver a {origin.tag}</button>}
            {!pinned && <button className="btn" onClick={() => setPinned(true)}><PanelRight size={16} /> Mostrar ficha</button>}
          </div>
        </div>

        <div className="mstage">
          <div className="explode-v" title="Despiece">
            <Layers size={17} />
            <input type="range" min="0" max="1" step="0.01" value={explode} onChange={(e) => setExplode(+e.target.value)} aria-label="Despiece" />
          </div>

          <div className="health-cols" style={{ gridTemplateRows: `repeat(${rows}, auto)` }} aria-label="Salud de las piezas">
            {m.components.map((c) => {
              const st = healthState(c.health).key;
              const bad = c.health < 70;
              return (
                <button key={c.id} className={`hrow${part === c.id ? ' on' : ''}${bad ? ' bad' : ''}`} onClick={() => setPart(part === c.id ? null : c.id)}>
                  <span className="hname">
                    {bad ? <TriangleAlert size={13} className="blink" style={{ color: c.health < 45 ? 'var(--crit)' : 'var(--warn)' }} /> : <i className={`dot ${st}`} />}
                    {c.name}
                  </span>
                  <span className="hval num">{c.health}%</span>
                  <span className="meter"><i className={bad ? 'blink' : ''} style={{ width: `${c.health}%`, background: STATE_COLOR[st] }} /></span>
                </button>
              );
            })}
          </div>

          <div className="viewer">
            <MachineView
              className="view"
              type={m.type}
              id={m.id}
              health={Object.fromEntries(m.components.map((c) => [c.id, c.health]))}
              names={Object.fromEntries(m.components.map((c) => [c.id, c.name]))}
              explode={explode}
              interactive
              labels
              parts={m.components}
              labelPad={195}
              dir={SIDE_VIEW}
              selected={part}
              onSelect={(p) => setPart((cur) => (cur === p ? null : p))}
              margin={1.04}
            />
          </div>
        </div>

        <section className={`cascade${cascadeOpen ? '' : ' closed'}`}>
          <div className="cascade-head">
            <button className="cascade-tab" onClick={() => setCascadeOpen((v) => !v)} aria-expanded={cascadeOpen} title={cascadeOpen ? 'Contraer cascada' : 'Abrir cascada'}>
              {cascadeOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
            <h3 className="t-title" style={{ fontSize: 16 }}>Cascada</h3>
            <Info title="Cascada">
              Vista de dependencias: qué máquinas dejan de producir si la de origen se detiene, según cómo están conectadas en la línea. Las líneas indican el riesgo de que la parada se propague (rojo alto, naranja medio, gris bajo) y cada nodo muestra la pérdida por hora estimada. Pulsa un nodo para ver su modelo y su ficha; aparecer aquí no significa que esa máquina esté averiada.
            </Info>
            <span className="t-label">
              {affected.length
                ? `Si falla ${origin.tag} se ven afectadas ${affected.length} máquinas, hasta ${money(totalRate)} por hora`
                : `${origin.tag} no afecta a otras máquinas`}
            </span>
            {cascadeOpen && (
              <div className="end">
                <span><i style={{ background: RISK_STROKE.high }} />Alto</span>
                <span><i style={{ background: RISK_STROKE.med }} />Medio</span>
                <span><i style={{ background: RISK_STROKE.low }} />Bajo</span>
              </div>
            )}
          </div>
          {cascadeOpen && <CascadeMap origin={origin} focusId={focusId} onPick={setFocusId} />}
        </section>
      </div>

      {pinned && (
        <MachineInfo
          key={m.id}
          className="docked"
          machine={m}
          part={part}
          context={context}
          go={go}
          clock={clock}
          pinned
          onPin={() => { setPinned(false); setExpanded(false); setCascadeOpen(true); }}
          onExpand={toggleExpand}
          expanded={expanded}
          onPickCascade={(id) => (nodes.some((n) => n.id === id) ? setFocusId(id) : go({ page: 'maquina', machine: id }))}
        />
      )}
    </div>
  );
}
