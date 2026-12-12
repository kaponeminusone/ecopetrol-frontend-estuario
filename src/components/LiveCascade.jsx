// Cascada HIPOTÉTICA: qué arrastra este equipo si se detiene y de qué depende.
// El grafo está declarado a mano (analytics/live_graph.py): el Excel no relaciona equipos entre sí.
// El estado de cada equipo viene de la capa en vivo (SIMULACIÓN).
import { Octagon, TrendingDown, CornerDownRight } from 'lucide-react';
import { useApi } from '../api/hooks';
import { useLive } from '../api/live';
import { findMachine } from '../data';
import { LabelChip, State, num } from './ui';
import { PendingData } from './charts';

// Qué le pasa a cada nodo aguas abajo en la simulación: las aristas hard encadenan paradas;
// una soft solo resta salud si su origen está parado (la degradación se propaga un nivel).
function effects(origin, nodes) {
  const stops = new Set([origin]);
  return [...nodes].sort((a, b) => a.depth - b.depth).map((n) => {
    if (n.type === 'hard' && stops.has(n.via)) { stops.add(n.equipment_id); return { ...n, effect: 'stop' }; }
    if (n.type === 'soft' && stops.has(n.via)) return { ...n, effect: 'soft' };
    return { ...n, effect: 'none' };
  });
}

export default function LiveCascade({ machine: m, go }) {
  const live = useLive();
  const { data, error, loading } = useApi('/api/live/cascade', { asset_id: m.id });
  if (error) {
    return <PendingData ids={[]} title="Sin capa en vivo">El backend no sirve la cascada ({error.message}). El grafo es HIPOTÉTICO y se genera con el pipeline en live/cascade.json.</PendingData>;
  }
  if (loading || !data) return <span className="t-sub">Cargando cascada…</span>;
  const down = effects(m.id, data.downstream);
  const goTo = (id) => { const x = findMachine(id); if (x) go?.({ page: 'maquina', machine: id, plant: x.plant }); };
  const Row = ({ id, icon, what, why, depth = 1, dim }) => {
    const x = findMachine(id);
    const la = live.byId.get(id);
    return (
      <li className={`cas-row${dim ? ' dim' : ''}`} style={{ marginLeft: (depth - 1) * 18 }}>
        <div className="cas-top">
          {depth > 1 ? <CornerDownRight size={13} className="cas-ind" /> : icon}
          <button className="link" onClick={() => goTo(id)}>{id}</button>
          <span className="cas-type">{x?.name ?? ''}</span>
          {x ? <State machine={x} /> : null}
        </div>
        <div className="cas-what">{what}</div>
        <small className="cas-why">
          {why}
          {la?.spare && <> · {la.spare.material_id}: {la.spare.stock != null ? `${num(la.spare.stock)} ${la.spare.unit}` : 'stock s/d'}{la.spare.lead_time_p50_days != null ? `, LT ${num(la.spare.lead_time_p50_days)} d` : ''}</>}
        </small>
      </li>
    );
  };
  return (
    <div className="cascade-live">
      <p className="cas-note"><LabelChip label="HIPOTÉTICO" /> {data.note} El estado de cada equipo es de la capa en vivo <LabelChip label="SIMULACIÓN" />; no cambia P0/P1/P2 ni los KPIs.</p>
      <div className="cas-cols">
        <div>
          <h4 className="t-label">Si {m.id} se detiene</h4>
          {down.length ? (
            <ul className="cas-list">
              {down.map((n) => (
                <Row key={n.equipment_id} id={n.equipment_id} depth={n.depth} dim={n.effect === 'none'}
                  icon={n.type === 'hard' ? <Octagon size={13} className="cas-hard" /> : <TrendingDown size={13} className="cas-soft" />}
                  what={n.effect === 'stop' ? 'Se detiene' : n.effect === 'soft' ? `Pierde el ${num(n.factor * 100)} % de la salud que pierda ${n.via}` : 'Sin efecto en la simulación: la degradación llega a un solo nivel'}
                  why={n.reason} />
              ))}
            </ul>
          ) : <span className="t-sub">Ningún equipo declarado aguas abajo.</span>}
        </div>
        <div>
          <h4 className="t-label">Depende de</h4>
          {data.upstream.length ? (
            <ul className="cas-list">
              {data.upstream.map((e) => (
                <Row key={e.from} id={e.from}
                  icon={e.type === 'hard' ? <Octagon size={13} className="cas-hard" /> : <TrendingDown size={13} className="cas-soft" />}
                  what={e.type === 'hard' ? `Si se detiene, ${m.id} también` : `${m.id} pierde el ${num(e.factor * 100)} % de la salud que pierda ${e.from}`}
                  why={e.reason} />
              ))}
            </ul>
          ) : <span className="t-sub">Ningún equipo declarado aguas arriba.</span>}
        </div>
      </div>
    </div>
  );
}
