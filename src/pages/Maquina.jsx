import { useEffect, useState } from 'react';
import { Layers, PanelRight, ArrowLeft, ChevronDown, ChevronUp, TriangleAlert, Package } from 'lucide-react';
import { MACHINE_TYPES, findMachine } from '../data';
import { MachineView, SIDE_VIEW } from '../three/Models';
import MachineInfo from '../components/MachineInfo';
import { State } from '../components/ui';
import Info from '../components/Info';
import { hmap } from './Planta';
import LiveCascade from '../components/LiveCascade';
import { livePart } from '../data';

export default function Maquina({ machine: origin, go, focus, clock, repair }) {
  const [part, setPart] = useState(focus.part);
  const [explode, setExplode] = useState(0);
  const [pinned, setPinned] = useState(() => localStorage.getItem('pinMachine') !== '0');
  const [expanded, setExpanded] = useState(false);
  const [cascadeOpen, setCascadeOpen] = useState(false);

  useEffect(() => { setPart(focus.part); }, [origin.id, focus.part]);
  useEffect(() => { localStorage.setItem('pinMachine', pinned ? '1' : '0'); }, [pinned]);
  useEffect(() => {
    setExplode(0);
    const t = setTimeout(() => setExplode(0.85), 400);
    return () => clearTimeout(t);
  }, [origin.id]);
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
      if (!v) setCascadeOpen(false);
      return !v;
    });
  };

  const m = findMachine(origin.id) ?? origin;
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
              {m.tag}, {m.area}. Modelo de referencia: {MACHINE_TYPES[m.type].label.toLowerCase()}
            </div>
            <h1 className="t-display">{m.name}</h1>
          </div>
          <State machine={m} />
          <div className="end">
            {!pinned && <button className="btn" onClick={() => setPinned(true)}><PanelRight size={16} /> Mostrar ficha</button>}
          </div>
        </div>

        <div className="mstage">
          <div className="explode-v" title="Despiece">
            <Layers size={17} />
            <input type="range" min="0" max="1" step="0.01" value={explode} onChange={(e) => setExplode(+e.target.value)} aria-label="Despiece" />
          </div>

          <div className="health-cols" style={{ gridTemplateRows: `repeat(${rows}, auto)` }} aria-label="Piezas del modelo">
            {m.components.map((c) => {
              const bad = c.state === 'crit' || c.state === 'warn';
              return (
                <button key={c.id} className={`hrow${part === c.id ? ' on' : ''}${bad ? ' bad' : ''}${c.linked ? ' linked' : ''}`} onClick={() => setPart(part === c.id ? null : c.id)}
                  title={c.linked ? `Pieza ligada a ${c.badge}: ${m.material?.name}` : 'Sin telemetría'}>
                  <span className="hname">
                    {bad ? <TriangleAlert size={13} className="blink" style={{ color: c.state === 'crit' ? 'var(--crit)' : 'var(--warn)' }} /> : c.linked ? <Package size={13} style={{ color: 'var(--ink-2)' }} /> : <i className="dot none" />}
                    {c.name}
                  </span>
                  <span className="hval">{m.live && c.id === livePart(m) && (m.downSince || m.live.health < 100) ? (m.downSince ? 'Parada (sim.)' : `${Math.round(m.live.health)} % (sim.)`) : c.linked ? c.badge : 'Sin telemetría'}</span>
                </button>
              );
            })}
          </div>

          <div className="viewer">
            <MachineView
              className="view"
              type={m.type}
              id={m.id}
              health={hmap(m)}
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
            <Info title="Cascada">Qué equipos dejan de producir si este se detiene. El Excel del reto no trae cómo están conectados los equipos: el grafo está declarado a mano y rotulado HIPOTÉTICO, sin afectar al modelo ni a los KPIs.</Info>
            <span className="t-label">HIPOTÉTICO</span>
          </div>
          {cascadeOpen && (
            <div style={{ padding: '4px 4px 8px', overflow: 'auto' }}>
              <LiveCascade machine={m} go={go} />
            </div>
          )}
        </section>
      </div>

      {pinned && (
        <MachineInfo
          key={m.id}
          className="docked"
          machine={m}
          part={part}
          go={go}
          clock={clock}
          pinned
          onPin={() => { setPinned(false); setExpanded(false); }}
          onExpand={toggleExpand}
          expanded={expanded}
          onRepair={repair}
        />
      )}
    </div>
  );
}
