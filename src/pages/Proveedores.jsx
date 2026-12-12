import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ArrowUp, ArrowDown, ArrowUpRight } from 'lucide-react';
import { SUPPLIERS_INFO, SPARES, SCORE_WEIGHTS, REFINERY_SITE, MACHINE_TYPES, findSupplier, scoreState } from '../data';
import { money, Meter, STATE_COLOR } from '../components/ui';
import Info from '../components/Info';

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const pct = (v, d = 0) => `${(v * 100).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d })} %`;
const num = (v, d = 0) => v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
const km = (v) => (v < 20 ? `${num(v, 1)} km` : `${num(Math.round(v))} km`);
const partName = (type, part) => MACHINE_TYPES[type]?.parts.find((p) => p.id === part)?.name ?? part;

const SORTS = [
  { id: 'score', label: 'Puntuación', get: (s) => -s.score },
  { id: 'lead', label: 'Plazo', get: (s) => s.leadP50 ?? Infinity },
  { id: 'distance', label: 'Cercanía', get: (s) => s.distanceKm },
  { id: 'price', label: 'Precio', get: (s) => s.priceIndex },
];
const KINDS = ['Fabricante', 'Distribuidor', 'Servicio técnico'];
const RANK = [...SUPPLIERS_INFO].sort((a, b) => b.score - a.score).map((s) => s.id);

// Ahorro si cada referencia se comprara al mejor precio cotizado (por unidad)
const SAVINGS = SPARES.reduce((acc, s) => {
  const habitual = s.quotes.find((q) => q.primary);
  const best = Math.min(...s.quotes.map((q) => q.price));
  if (habitual && best < habitual.price) { acc.value += habitual.price - best; acc.n += 1; }
  return acc;
}, { value: 0, n: 0 });

/* Anillo de puntuación (0–100) */
function ScoreRing({ value, size = 40, stroke = 4.5, label = true }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const st = scoreState(value);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="score-ring" aria-label={`Puntuación ${value} de 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efeff3" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={STATE_COLOR[st.key]} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(value / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      {label && <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.3} fontWeight="650" fill="var(--ink)">{value}</text>}
    </svg>
  );
}

/* Mapa de cercanía: la refinería al centro, cada proveedor según rumbo y distancia (escala logarítmica) */
function ProximityMap({ active, onPick }) {
  const W = 356, H = 220, cx = W / 2, cy = H / 2 + 4, R = 98;
  const maxKm = 1000;
  const rOf = (d) => (Math.log10(1 + d) / Math.log10(1 + maxKm)) * R;
  const placed = SUPPLIERS_INFO.map((s, i) => {
    const same = SUPPLIERS_INFO.filter((o, j) => j < i && Math.abs(o.distanceKm - s.distanceKm) < 15 && Math.abs(o.bearing - s.bearing) < 8).length;
    const a = ((s.bearing + same * 9) * Math.PI) / 180;
    const r = rOf(s.distanceKm);
    return { s, x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="prox-map" role="img" aria-label="Distancia de los proveedores a la refinería">
      {[10, 100, 1000].map((d) => (
        <g key={d}>
          <circle cx={cx} cy={cy} r={rOf(d)} fill="none" stroke="#e5e5ea" strokeDasharray={d === 1000 ? '0' : '3 4'} />
          <text x={cx + rOf(d) * 0.71 + 4} y={cy - rOf(d) * 0.71 - 4} fontSize="10.5" fill="var(--ink-3)">{d === 1000 ? '1.000 km' : `${d} km`}</text>
        </g>
      ))}
      <text x={cx} y={14} fontSize="10.5" fill="var(--ink-3)" textAnchor="middle">N</text>
      {placed.map(({ s, x, y }) => {
        const on = s.id === active;
        return (
          <g key={s.id} className={`prox-pt${on ? ' on' : ''}`} onClick={() => onPick(s.id)}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke={on ? 'var(--ink)' : 'transparent'} strokeWidth="1.2" strokeDasharray="2 3" />
            <circle cx={x} cy={y} r={on ? 6 : 4.5} fill={on ? 'var(--ink)' : '#c7c7cc'} stroke="#fff" strokeWidth="2" />
            {on && <text x={x} y={y - 11} fontSize="11.5" fontWeight="600" textAnchor="middle" fill="var(--ink)">{s.city}</text>}
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="7" fill="var(--data-green)" stroke="#fff" strokeWidth="2.5" />
      <text x={cx} y={cy + 20} fontSize="11" textAnchor="middle" fill="var(--ink-2)">Refinería</text>
    </svg>
  );
}

/* Comparativa de precios de una referencia entre proveedores */
function PriceCompare({ code, setCode, go, active }) {
  const spare = SPARES.find((s) => s.code === code) ?? SPARES[0];
  const quotes = [...spare.quotes].sort((a, b) => a.price - b.price);
  const best = quotes[0].price;
  const fastest = Math.min(...quotes.map((q) => q.lead));
  const habitual = spare.quotes.find((q) => q.primary);
  const saving = habitual.price - best;
  const options = [...SPARES].sort((a, b) => b.quotes.length - a.quotes.length || a.code.localeCompare(b.code));
  return (
    <section className="sec compare">
      <h3 className="sec-title">Comparativa de precios
        <Info title="Comparativa de precios">Precio unitario y plazo cotizados por cada proveedor que ofrece la referencia. El habitual es el que compra hoy la planta; el alternativo es la segunda fuente aprobada.</Info>
        <span className="end">{spare.quotes.length > 1 ? `${spare.quotes.length} cotizaciones` : 'Proveedor único'}</span>
      </h3>
      <select className="select-mini cmp-select" value={spare.code} onChange={(e) => setCode(e.target.value)} aria-label="Referencia">
        {options.map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}{s.quotes.length > 1 ? '' : ' (única)'}</option>)}
      </select>
      <div className="cmp-rows">
        {quotes.map((q) => {
          const sup = findSupplier(q.supplier);
          const diff = q.price / best - 1;
          return (
            <div key={q.supplier} className={`cmp-row${sup?.id === active ? ' on' : ''}`}>
              <div className="who">
                <b>{q.supplier}</b>
                <span className="tags">
                  {q.primary && <i className="tg">Habitual</i>}
                  {quotes.length > 1 && q.price === best && <i className="tg good">Mejor precio</i>}
                  {quotes.length > 1 && q.lead === fastest && <i className="tg">Más rápido</i>}
                </span>
              </div>
              <div className="cmp-num">
                <b className="num">{money(q.price)}</b>
                {quotes.length > 1 && <small className={`num ${diff > 0 ? 'bad' : 'good'}`}>{diff > 0 ? `+${pct(diff, diff < 0.1 ? 1 : 0)}` : 'el menor'}</small>}
              </div>
              <span className="num lead">{q.lead} d</span>
            </div>
          );
        })}
      </div>
      <div className="cmp-foot">
        {saving > 0
          ? <span>Cambiar a <b>{quotes[0].supplier}</b> ahorra <b>{money(saving)}</b> por unidad ({pct(saving / habitual.price)}){quotes[0].lead > habitual.lead ? `, con ${quotes[0].lead - habitual.lead} días más de espera` : ''}.</span>
          : <span>El proveedor habitual ya ofrece el mejor precio.</span>}
        <button className="link" onClick={() => go({ page: 'inventario', spare: spare.code })}>Ver en inventario <ArrowUpRight size={13} /></button>
      </div>
    </section>
  );
}

function SupplierSheet({ s, go, tab, setTab, code, setCode, onPickSupplier }) {
  const st = scoreState(s.score);
  const rank = RANK.indexOf(s.id) + 1;
  return (
    <aside className="sheet docked prov-sheet" aria-label={`Ficha de ${s.name}`}>
      <div className="sheet-head">
        <div className="titles">
          <div className="tag">{s.kind}, {s.category.toLowerCase()}</div>
          <h2>{s.name}</h2>
          <span className="state"><i className={`dot ${st.key}`} />{st.label}</span>
          <div className="seg prov-tabs" role="tablist" aria-label="Vista">
            <button role="tab" aria-selected={tab === 'ficha'} className={tab === 'ficha' ? 'on' : ''} onClick={() => setTab('ficha')}>Ficha</button>
            <button role="tab" aria-selected={tab === 'precios'} className={tab === 'precios' ? 'on' : ''} onClick={() => setTab('precios')}>Comparar precios</button>
          </div>
        </div>
      </div>
      <div className="sheet-body" key={tab}>
        {tab === 'precios' ? <PriceCompare code={code} setCode={setCode} go={go} active={s.id} /> : <>
        <section className="sec">
          <h3 className="sec-title">Puntuación general
            <Info title="Cómo se calcula">Promedio ponderado de cinco criterios en escala 0–100: plazo de entrega típico (30 %), entregas a tiempo (25 %), precio frente a la mejor cotización (20 %), calidad de lo recibido (15 %) y cercanía por carretera (10 %).</Info>
            <span className="end">#{rank} de {SUPPLIERS_INFO.length}</span>
          </h3>
          <div className="score-block">
            <ScoreRing value={s.score} size={84} stroke={7} />
            <div className="score-parts">
              {SCORE_WEIGHTS.map((c) => (
                <div key={c.id} className="sp-row">
                  <span>{c.label} <small>{Math.round(c.w * 100)} %</small></span>
                  <Meter value={Math.round(s.parts[c.id])} width={72} />
                  <b className="num">{Math.round(s.parts[c.id])}</b>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec">
          <h3 className="sec-title">Tiempos de espera</h3>
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div><dt>Plazo típico</dt><dd>{s.leadP50 != null ? `${num(s.leadP50, s.leadP50 % 1 ? 1 : 0)} días` : '—'}</dd><dd><small>mediana de sus referencias</small></dd></div>
            <div><dt>Peor caso</dt><dd>{s.leadP90 != null ? `${s.leadP90} días` : '—'}</dd><dd><small>percentil 90</small></dd></div>
            <div><dt>Entregas a tiempo</dt><dd>{pct(s.onTime)}</dd><dd><small>retraso medio {num(s.delayDays, 1)} días</small></dd></div>
            <div><dt>Respuesta a cotización</dt><dd>{s.responseHours} h</dd><dd><small>{s.orders12m} pedidos en 12 meses</small></dd></div>
          </dl>
        </section>

        <section className="sec">
          <h3 className="sec-title">Ubicación y distancia</h3>
          <dl className="kv-grid kv" style={{ margin: '0 0 8px' }}>
            <div><dt>Sede</dt><dd>{s.city}</dd><dd><small>{s.zone}</small></dd></div>
            <div><dt>Distancia a la refinería</dt><dd>{km(s.roadKm)} <small>por carretera</small></dd><dd><small>{km(s.distanceKm)} en línea recta, ≈ {s.transitHours < 1 ? `${Math.max(10, Math.round(s.transitHours * 60))} min` : `${num(s.transitHours, 1)} h`} de tránsito</small></dd></div>
          </dl>
          <ProximityMap active={s.id} onPick={onPickSupplier} />
        </section>

        <section className="sec">
          <h3 className="sec-title">Materiales que ofrece <span className="end">{s.offers.length}</span></h3>
          <div className="offers">
            {s.offers.map((o) => {
              const diff = o.price / o.best - 1;
              const alt = o.others[0];
              return (
                <button key={o.spare} className="offer" onClick={() => { setCode(o.spare); setTab('precios'); }} title="Comparar precios">
                  <div className="o-main">
                    <b>{o.name}</b>
                    <small>{o.spare}, {partName(o.type, o.part).toLowerCase()} · {o.primary ? 'habitual' : 'alternativo'}</small>
                  </div>
                  <div className="o-num">
                    <b className="num">{money(o.price)}</b>
                    <small className="num">{o.lead} días</small>
                  </div>
                  <div className={`o-cmp ${!o.compared ? '' : diff <= 0 ? 'good' : 'bad'}`}>
                    {!o.compared ? 'Único' : diff <= 0 ? 'Mejor precio' : `+${pct(diff, diff < 0.1 ? 1 : 0)} vs ${alt?.supplier.split(' ')[0]}`}
                  </div>
                </button>
              );
            })}
          </div>
          <button className="link" style={{ marginTop: 10, fontSize: 13 }} onClick={() => go({ page: 'inventario' })}>Ir al inventario <ArrowUpRight size={13} /></button>
        </section>

        <section className="sec">
          <h3 className="sec-title">Certificaciones</h3>
          <div className="chips">{s.certs.map((c) => <span key={c} className="chip" style={{ background: 'var(--fill)', cursor: 'default' }}>{c}</span>)}</div>
        </section>
        </>}
      </div>
    </aside>
  );
}

export default function Proveedores({ go, focus }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ id: 'score', dir: 1 });
  const [kind, setKind] = useState('');
  const [active, setActive] = useState(focus.supplier ?? RANK[0]);
  const [code, setCode] = useState(null);
  const [tab, setTab] = useState('ficha');
  const searchRef = useRef();

  useEffect(() => { if (focus.supplier) setActive(focus.supplier); }, [focus.supplier]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'f' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !e.ctrlKey) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const rows = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const by = SORTS.find((x) => x.id === sort.id);
    return SUPPLIERS_INFO
      .filter((s) => (!kind || s.kind === kind) && tokens.every((t) => norm([s.name, s.category, s.city, s.zone, ...s.offers.map((o) => `${o.spare} ${o.name}`)].join(' ')).includes(t)))
      .sort((a, b) => (by.get(a) - by.get(b)) * sort.dir);
  }, [q, sort, kind]);

  const current = findSupplier(active) ?? rows[0] ?? SUPPLIERS_INFO[0];
  const compareCode = code ?? (current.offers.find((o) => o.compared) ?? current.offers[0])?.spare ?? SPARES[0].code;
  const pick = (id) => { setActive(id); setCode(null); go({ page: 'proveedores', supplier: id }); };
  const avgLead = SUPPLIERS_INFO.reduce((a, s) => a + (s.leadP50 ?? 0), 0) / SUPPLIERS_INFO.length;
  const toggleSort = (id) => setSort((s) => ({ id, dir: s.id === id ? -s.dir : 1 }));

  return (
    <div className="inv prov">
      <div className="page-title">
        <h1 className="t-display">Proveedores</h1>
        <span className="prov-info"><Info title="Datos de demostración">Proveedores, precios, plazos y ubicaciones son datos de ejemplo: la base de datos de la planta no trae ubicación ni cotizaciones comparables. Las distancias se miden desde {REFINERY_SITE.name} ({REFINERY_SITE.city}).</Info></span>
        <span className="t-sub" style={{ paddingBottom: 3 }}>
          {SUPPLIERS_INFO.length} proveedores, {SPARES.length} referencias, plazo típico medio {num(avgLead, 1)} días
        </span>
        <div className="sel-bar">
          {SAVINGS.n > 0 && <span>Comprando al mejor precio: <b>{money(SAVINGS.value)}</b> menos por unidad en {SAVINGS.n} referencias</span>}
        </div>
      </div>

      <div className="inv-tools">
        <div className="search">
          <Search size={16} />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Proveedor, ciudad o material, por ejemplo rodamiento" />
          {q ? <button className="clear icon-btn" style={{ width: 26, height: 26, right: 8 }} onClick={() => setQ('')} aria-label="Limpiar"><X size={14} /></button> : <span className="kbd">F</span>}
        </div>
        <div className="chips" role="group" aria-label="Ordenar por">
          {SORTS.map((x) => (
            <button key={x.id} className={`chip${sort.id === x.id ? ' on' : ''}`} onClick={() => toggleSort(x.id)}>
              {x.label} {sort.id === x.id && (sort.dir > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
            </button>
          ))}
        </div>
        <select className="select-mini" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de proveedor" style={{ marginLeft: 'auto' }}>
          <option value="">Todos los tipos</option>
          {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      <div className="inv-body prov-body">
        <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th onClick={() => toggleSort('score')}>Proveedor</th>
                  <th onClick={() => toggleSort('distance')}>Ubicación</th>
                  <th className="r" onClick={() => toggleSort('lead')}>Plazo típico</th>
                  <th className="r">A tiempo</th>
                  <th className="r" onClick={() => toggleSort('price')}>Precio</th>
                  <th className="r">Materiales</th>
                  <th className="r" onClick={() => toggleSort('score')}>Puntuación</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const st = scoreState(s.score);
                  return (
                    <tr key={s.id} className={current.id === s.id ? 'on' : ''} onClick={() => pick(s.id)}>
                      <td><div style={{ fontWeight: 560 }}>{s.name}</div><div className="t-label">{s.category}</div></td>
                      <td style={{ color: 'var(--ink-2)' }}>{s.city}<div className="t-label">{km(s.roadKm)}</div></td>
                      <td className="r">{s.leadP50 != null ? `${num(s.leadP50, s.leadP50 % 1 ? 1 : 0)} d` : '—'}<div className="t-label">P90 {s.leadP90} d</div></td>
                      <td className="r">{pct(s.onTime)}</td>
                      <td className="r">
                        {s.comparedCount === 0 ? <span style={{ color: 'var(--ink-3)' }}>Sin comparar</span>
                          : s.priceIndex <= 1.0005 ? <span style={{ color: 'var(--green-ink)', fontWeight: 560 }}>Mejor</span>
                            : <span>+{pct(s.priceIndex - 1, 1)}</span>}
                        <div className="t-label">{s.comparedCount} comparadas</div>
                      </td>
                      <td className="r">{s.offers.length}</td>
                      <td className="r">
                        <span className="score-cell"><ScoreRing value={s.score} size={34} stroke={4} /><span className="state" style={{ fontSize: 12.5 }}><i className={`dot ${st.key}`} />{st.label}</span></span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <div className="t-sub" style={{ padding: 40, textAlign: 'center' }}>Ningún proveedor coincide. Cambia la búsqueda o el tipo.</div>}
        </div>
        <SupplierSheet s={current} go={go} tab={tab} setTab={setTab} code={compareCode} setCode={setCode} onPickSupplier={pick} />
      </div>
    </div>
  );
}
