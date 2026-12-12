import { useState } from 'react';
import { Pin, PinOff, X, ArrowUpRight, ChevronDown, ChevronRight, Copy, Maximize2, Minimize2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ReferenceLine, ResponsiveContainer, Cell } from 'recharts';
import { MACHINE_TYPES, ALL_MACHINES, sparesFor, findMachine, WORK_ORDERS, healthState, NOW, shiftOf, supplierId } from '../data';
import Info from './Info';
import { State, Meter, money, fmtDate, STATE_COLOR } from './ui';

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const RISK_TXT = { high: 'Riesgo alto', med: 'Riesgo medio', low: 'Riesgo bajo' };
const RISK_COLOR = { high: 'var(--crit)', med: 'var(--warn)', low: 'var(--ink-3)' };

function StockTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tt">
      <div className="h"><span>{p.m}</span><span>{p.fc ? 'Previsión' : 'Consumo real'}</span></div>
      <div className="r"><i style={{ background: p.fc ? 'var(--data-green)' : 'var(--ink)' }} />Unidades<b>{p.v}</b></div>
    </div>
  );
}

function CascadeTree({ items, onPick, depth = 0 }) {
  const [open, setOpen] = useState({});
  return (
    <ul className={depth ? undefined : 'tree'}>
      {items.map((n) => {
        const m = findMachine(n.machine);
        const isOpen = open[n.machine] !== false;
        return (
          <li key={n.machine}>
            <div className="t-row">
              <button className="tog" onClick={() => setOpen((o) => ({ ...o, [n.machine]: !isOpen }))} disabled={!n.children.length} aria-label="Expandir">
                {n.children.length ? (isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}
              </button>
              <i className="dot" style={{ background: RISK_COLOR[n.risk] }} title={RISK_TXT[n.risk]} />
              <span style={{ fontWeight: 560 }}>{m?.tag}</span>
              <span className="why">{m?.name}</span>
              {m && (
                <button className="icon-btn" style={{ marginLeft: 'auto', width: 28, height: 28 }} onClick={() => onPick?.(m.id)} title={`Ver ${m.tag}`}>
                  <ArrowUpRight size={15} />
                </button>
              )}
            </div>
            {isOpen && n.children.length > 0 && <CascadeTree items={n.children} onPick={onPick} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

export default function MachineInfo({ machine: m, part: partId, context, go, clock, pinned, onPin, onClose, onPickCascade, onExpand, expanded, className = '', style }) {
  const [copied, setCopied] = useState(false);
  const part = m.components.find((c) => c.id === partId) ?? m.worst;
  const similar = ALL_MACHINES.filter((x) => x.type === m.type && x.id !== m.id);
  const spare = sparesFor(m, part.id)[0];
  const lastWO = WORK_ORDERS.filter((w) => w.machine === m.id).sort((a, b) => b.created - a.created)[0];

  // Pérdidas en tiempo real
  const now = clock ?? NOW;
  const downHours = m.downSince ? (now - m.downSince) / 3600000 : 0;
  const shiftStart = shiftOf(now).start;
  const cascadeRate = context ? m.lossPerHour * (context.risk === 'high' ? 1 : context.risk === 'med' ? 0.5 : 0.2) : 0;
  const degradeRate = m.health < 70 ? m.lossPerHour * (1 - m.health / 100) * 0.15 : 0;
  const rate = m.downSince ? m.lossPerHour : cascadeRate || degradeRate;
  const loss = m.downSince ? downHours * m.lossPerHour : ((now - shiftStart) / 3600000) * rate;
  const repairH = 4 + (spare && spare.qty === 0 ? spare.lead * 24 : 0);
  const pFail = Math.min(96, Math.max(2, Math.round(100 - part.health * 0.9 + (m.rul < 15 ? 20 : 0))));

  const stock = spare
    ? [...spare.consumption.map((v, i) => ({ m: MONTHS[i], v })), ...spare.forecast.map((v, i) => ({ m: MONTHS[i], v, fc: true }))]
    : [];

  return (
    <aside className={`sheet ${className}${expanded ? ' wide' : ''}`} style={style} aria-label={`Ficha de ${m.name}`}>
      <div className="sheet-head">
        <div className="titles">
          <div className="tag">{m.tag}, {MACHINE_TYPES[m.type].label.toLowerCase()}</div>
          <h2>{m.name}</h2>
          <State machine={m} />
        </div>
        <div className="tools">
          {onPin && (
            <button className={`icon-btn${pinned ? ' on' : ''}`} onClick={onPin} title={pinned ? 'Desfijar' : 'Fijar a la derecha'}>
              {pinned ? <PinOff size={16} /> : <Pin size={16} />}
            </button>
          )}
          {onExpand
            ? <button className={`icon-btn${expanded ? ' on' : ''}`} onClick={onExpand} title={expanded ? 'Reducir ficha' : 'Ampliar ficha'}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
            : go && <button className="icon-btn" onClick={() => go({ page: 'maquina', machine: m.id, plant: m.plant, part: part.id })} title="Abrir despiece y ficha completa"><ArrowUpRight size={17} /></button>}
          {onClose && <button className="icon-btn" onClick={onClose} title="Cerrar"><X size={17} /></button>}
        </div>
      </div>

      <div className="sheet-body">
        {context && (
          <div className="context-note">
            Afectada si falla <b>{context.origin.tag}</b>: {context.why.toLowerCase()}. {RISK_TXT[context.risk]}. No implica avería propia, pero deja de producir mientras dure la parada de origen.
          </div>
        )}

        <div className="sheet-cols">
        <div className="sheet-col">
        <section className="sec">
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div>
              <dt>Referencia</dt>
              <dd>
                <button className="link" onClick={() => { navigator.clipboard?.writeText(m.tag); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                  {m.tag} <Copy size={12} />
                </button>
                {copied && <small> copiada</small>}
              </dd>
            </div>
            <div><dt>Ubicación</dt><dd>{m.area}</dd></div>
            <div><dt>Máquinas similares</dt><dd>{similar.length ? <>{similar.length} <small>en {new Set(similar.map((s) => s.plant)).size} plantas</small></> : 'Ninguna'}</dd></div>
            <div><dt>Estado</dt><dd><State machine={m} /> <small>{m.health}%</small></dd></div>
          </dl>
        </section>

        <section className="sec">
          <h3 className="sec-title">Mantenimiento</h3>
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div>
              <dt>Último mantenimiento</dt>
              <dd>{fmtDate(new Date(m.lastMaint))}</dd>
              {lastWO && go && <dd><button className="link" style={{ fontSize: 12.5 }} onClick={() => go({ page: 'historial', wo: lastWO.id })}>Orden {lastWO.id}</button></dd>}
            </div>
            <div>
              <dt>Componente</dt>
              <dd>{part.name}</dd>
              <dd style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}><Meter value={part.health} width={70} /><small>{part.health}%</small></dd>
            </div>
          </dl>
        </section>

        <section className="sec">
          <h3 className="sec-title">Repuesto</h3>
          {spare ? (
            <dl className="kv-grid kv" style={{ margin: 0 }}>
              <div>
                <dt>Estado del material</dt>
                <dd>
                  <button className="link" onClick={() => go?.({ page: 'inventario', spare: spare.code })}>{spare.code} <ArrowUpRight size={13} /></button>
                </dd>
                <dd><small>{spare.qty === 0 ? 'Sin stock' : spare.qty < spare.min ? `Bajo mínimo, ${spare.qty} de ${spare.min}` : `${spare.qty} en stock`}</small></dd>
              </div>
              <div><dt>Proveedor seleccionado</dt><dd>{go ? <button className="link" onClick={() => go({ page: 'proveedores', supplier: supplierId(spare.supplier) })}>{spare.supplier}</button> : spare.supplier}</dd>{spare.altSupplier && <dd><small>Alternativo: {spare.altSupplier}</small></dd>}</div>
              <div><dt>Ubicación en bodega</dt><dd>{spare.location}</dd></div>
              <div>
                <dt>Reposición estimada</dt>
                <dd>{spare.qty > 0 ? `${repairH} h` : `${spare.lead} días + 4 h`}</dd>
                <dd><small>{spare.qty > 0 ? 'Material disponible' : 'Esperando proveedor'}</small></dd>
              </div>
              <div className="full"><dt>Material</dt><dd>{spare.name}</dd></div>
            </dl>
          ) : <span className="t-sub">Sin repuesto asociado</span>}
        </section>

        </div>
        <div className="sheet-col">
        <section className="sec">
          <h3 className="sec-title">Pérdida por demora <Info title="Pérdida por demora">Se recalcula cada segundo. Si la máquina está parada: horas de parada por el coste horario de la línea (producción que no sale más personal y energía en espera). Si sigue en marcha pero degradada: la pérdida por bajo rendimiento en el turno actual. Si está afectada en cascada: el coste horario de la línea ponderado por el riesgo (alto 100 %, medio 50 %, bajo 20 %). «Si se detuviera hoy» suma las horas de reparación y, si no hay repuesto, el plazo del proveedor.</Info><span className="end">en tiempo real, turno {shiftOf(now).name}</span></h3>
          <div className={`loss${m.downSince || context ? ' live' : ''}`}>{money(loss, m.downSince ? 0 : 2)}</div>
          <div className="t-label" style={{ marginTop: 4 }}>
            {m.downSince
              ? `Parada desde hace ${downHours.toFixed(1).replace('.', ',')} h, a ${money(m.lossPerHour)} por hora`
              : context
                ? `Pérdida en cascada en este turno, ${money(rate)} por hora`
                : degradeRate
                  ? `Bajo rendimiento en este turno, ${money(degradeRate)} por hora`
                  : 'Sin pérdidas en este turno'}
          </div>
          {!m.downSince && <div className="t-label" style={{ marginTop: 8 }}>Si se detuviera hoy: <b style={{ color: 'var(--ink)' }}>{money(repairH * m.lossPerHour)}</b></div>}
        </section>

        <section className="sec">
          <h3 className="sec-title">Modelo de predicción <Info title="Gradient Boosting">Es un conjunto de cientos de árboles de decisión pequeños entrenados uno tras otro: cada árbol corrige los errores que dejaron los anteriores. Aprende de vibración, temperatura, corriente, horas de marcha y del historial de fallos de máquinas parecidas para estimar cuántos días le quedan a la pieza (vida útil restante). La confianza es el porcentaje de predicciones pasadas que acertaron con un margen de ±20 %.</Info><span className="end">Confianza {m.confidence}%</span></h3>
          <div className="t-label">Gradient Boosting de vida útil, versión 2.3</div>
          <div className="metric-row">
            <div><b style={{ color: STATE_COLOR[healthState(part.health).key] }}>{m.rul} d</b><span>Vida útil restante</span></div>
            <div><b>{pFail}%</b><span>Fallo en 30 días</span></div>
            <div><b>{part.health}%</b><span>Salud de la pieza</span></div>
          </div>
          <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--ink-2)' }}>
            {m.downSince
              ? <>Equipo parado. Prioriza la reparación de {m.worst.name.toLowerCase()}.</>
              : m.health < 70
                ? <>Intervenir antes del <b style={{ color: 'var(--ink)' }}>{fmtDate(new Date(NOW.getTime() + Math.max(2, m.rul - 4) * 86400000))}</b>, en la ventana de menor carga.</>
                : 'Sin acción recomendada.'}
          </p>
        </section>

        <section className="sec">
          <h3 className="sec-title">Predicción de stock <Info title="Predicción de stock">Barras grises: unidades consumidas cada mes del último año. Barras verdes: consumo previsto para los próximos 3 meses, calculado con suavizado exponencial de Holt sobre 24 meses de historial (sigue el nivel y la tendencia). La línea discontinua es el stock actual: si la suma de las barras verdes la supera, el material se agotará antes de que acabe el trimestre.</Info><span className="end">{spare ? `${spare.code}, unidades por mes` : ''}</span></h3>
          {spare ? (
            <div style={{ height: 120, marginLeft: -6 }}>
              <ResponsiveContainer>
                <BarChart data={stock} margin={{ top: 8, right: 4, left: -26, bottom: 0 }} barCategoryGap={3}>
                  <XAxis dataKey="m" tick={{ fill: '#a1a1a6', fontSize: 10 }} axisLine={false} tickLine={false} interval={2} />
                  <YAxis tick={{ fill: '#a1a1a6', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} width={44} />
                  <Tooltip content={<StockTip />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
                  <ReferenceLine y={spare.qty} stroke="#a1a1a6" strokeDasharray="3 3" label={{ value: `Stock ${spare.qty}`, fill: '#6e6e73', fontSize: 10.5, position: 'insideTopRight' }} />
                  <Bar dataKey="v" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    {stock.map((d, i) => <Cell key={i} fill={d.fc ? '#2fb05a' : '#3a3a3c'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <span className="t-sub">Sin datos</span>}
          {spare && <div className="legend" style={{ marginTop: 6 }}><span><i style={{ background: '#3a3a3c' }} />Últimos 12 meses</span><span><i style={{ background: '#2fb05a' }} />Próximos 3 meses</span></div>}
        </section>

        </div>
        </div>
        <section className="sec sec-full">
          <h3 className="sec-title">Cascada <Info title="Cascada">Lista de máquinas que dejan de producir, o producen menos, si esta se detiene, según cómo están conectadas en la línea. El color indica el riesgo de que la parada se propague: rojo alto, naranja medio, gris bajo. Que una máquina aparezca aquí no significa que esté averiada.</Info><span className="end">{m.cascade.length ? 'qué se detiene si falla' : ''}</span></h3>
          {m.cascade.length ? <CascadeTree items={m.cascade} onPick={onPickCascade} /> : <span className="t-sub">No afecta a otras máquinas.</span>}
        </section>
      </div>
    </aside>
  );
}
