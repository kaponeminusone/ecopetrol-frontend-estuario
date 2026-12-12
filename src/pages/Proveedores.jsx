import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ArrowUp, ArrowDown, ArrowUpRight, MapPin } from 'lucide-react';
import { SUPPLIERS_INFO, SPARES, SCORE_WEIGHTS, SUPPLIER_SCORE_DEF, REFINERY_SITE, findSupplier, findSpare, scoreState, ORDERS, ACTION_TXT } from '../data';
import { useApi } from '../api/hooks';
import { money, cop, num, pct, fmtDate, Meter, STATE_COLOR, LabelChip } from '../components/ui';
import Info from '../components/Info';

/* Proveedores PV-01…PV-12 con cifras calculadas de las 411 OC del Excel (hoja Compras).
   El Excel no trae ubicación: la ciudad se puede asignar a mano y queda rotulada HIPOTÉTICO. */

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Diferencia relativa con signo, sin «-0,0 %»
const signedPct = (v) => { if (v == null) return '—'; const r = Math.round(v * 1000) / 10; return `${r > 0 ? '+' : r < 0 ? '−' : ''}${num(Math.abs(r), 1)} %`; };
const km = (v) => (v < 20 ? `${num(v, 1)} km` : `${num(Math.round(v))} km`);

// Ciudades para el supuesto de ubicación (coordenadas geográficas reales de cada ciudad)
const CITIES = {
  Cartagena: [10.391, -75.479], Barranquilla: [10.964, -74.796], 'Santa Marta': [11.241, -74.205], Sincelejo: [9.305, -75.397],
  Montería: [8.748, -75.881], Bucaramanga: [7.119, -73.123], Barrancabermeja: [7.065, -73.854], Cúcuta: [7.894, -72.508],
  Medellín: [6.244, -75.581], Bogotá: [4.711, -74.072], Cali: [3.452, -76.532], Houston: [29.76, -95.37],
};
function haversineKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearingDeg(a, b) {
  const rad = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * rad) * Math.cos(b[0] * rad);
  const x = Math.cos(a[0] * rad) * Math.sin(b[0] * rad) - Math.sin(a[0] * rad) * Math.cos(b[0] * rad) * Math.cos((b[1] - a[1]) * rad);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}
const SITE = [REFINERY_SITE.lat, REFINERY_SITE.lon];
const CITY_KEY = 'rdop-supplier-city-v1';
const loadCities = () => { try { return JSON.parse(localStorage.getItem(CITY_KEY) || '{}'); } catch { return {}; } };
const geo = (city) => {
  if (!city || !CITIES[city]) return null;
  const d = haversineKm(SITE, CITIES[city]);
  return { city, distanceKm: d, roadKm: d * 1.3, bearing: bearingDeg(SITE, CITIES[city]) };
};

const SORTS = [
  { id: 'score', label: 'Puntuación', get: (s) => -(s.score ?? -1) },
  { id: 'lead', label: 'Plazo', get: (s) => s.leadP50 ?? Infinity },
  { id: 'onTime', label: 'Cumplimiento', get: (s) => -(s.onTime ?? -1) },
  { id: 'price', label: 'Precio', get: (s) => s.priceVs ?? Infinity },
];
const FAMILIES = [...new Set(SUPPLIERS_INFO.flatMap((s) => s.families))].sort();
const RANK = [...SUPPLIERS_INFO].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).map((s) => s.id);
const ORDERS_BY_SUP = ORDERS.reduce((acc, o) => ((acc[o.supplier_id] ??= []).push(o), acc), {});
const PART_LABEL = { lead_time: 'Plazo P50', on_time: 'Entregas a tiempo', delay: 'Retraso mediano', price: 'Precio vs. catálogo' };

/* Anillo de puntuación (0–100) */
function ScoreRing({ value, size = 40, stroke = 4.5, label = true }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const st = scoreState(value);
  const v = value ?? 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="score-ring" aria-label={`Puntuación ${num(v)} de 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efeff3" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={STATE_COLOR[st.key]} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      {label && <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.3} fontWeight="650" fill="var(--ink)">{value == null ? '—' : num(value)}</text>}
    </svg>
  );
}

/* Mapa de cercanía (HIPOTÉTICO): solo proveedores con ciudad asignada */
function ProximityMap({ active, onPick, cities }) {
  const W = 356, H = 220, cx = W / 2, cy = H / 2 + 4, R = 98;
  const maxKm = 1000;
  const rOf = (d) => (Math.log10(1 + Math.min(d, 4000)) / Math.log10(1 + maxKm)) * R;
  const located = SUPPLIERS_INFO.map((s) => ({ s, g: geo(cities[s.id]) })).filter((x) => x.g);
  const placed = located.map(({ s, g }, i) => {
    const same = located.filter((o, j) => j < i && o.g.city === g.city).length;
    const a = ((g.bearing + same * 12) * Math.PI) / 180;
    const r = rOf(g.distanceKm) + same * 4;
    return { s, g, x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="prox-map" role="img" aria-label="Distancia supuesta de los proveedores a la refinería">
      {[10, 100, 1000].map((d) => (
        <g key={d}>
          <circle cx={cx} cy={cy} r={rOf(d)} fill="none" stroke="#e5e5ea" strokeDasharray={d === 1000 ? '0' : '3 4'} />
          <text x={cx + rOf(d) * 0.71 + 4} y={cy - rOf(d) * 0.71 - 4} fontSize="10.5" fill="var(--ink-3)">{d === 1000 ? '1.000 km' : `${d} km`}</text>
        </g>
      ))}
      <text x={cx} y={14} fontSize="10.5" fill="var(--ink-3)" textAnchor="middle">N</text>
      {placed.map(({ s, g, x, y }) => {
        const on = s.id === active;
        return (
          <g key={s.id} className={`prox-pt${on ? ' on' : ''}`} onClick={() => onPick(s.id)}>
            <title>{`${s.id}: ${g.city}`}</title>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke={on ? 'var(--ink)' : 'transparent'} strokeWidth="1.2" strokeDasharray="2 3" />
            <circle cx={x} cy={y} r={on ? 6 : 4.5} fill={on ? 'var(--ink)' : '#c7c7cc'} stroke="#fff" strokeWidth="2" />
            {on && <text x={x} y={y - 11} fontSize="11.5" fontWeight="600" textAnchor="middle" fill="var(--ink)">{g.city}</text>}
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="7" fill="var(--data-green)" stroke="#fff" strokeWidth="2.5" />
      <text x={cx} y={cy + 20} fontSize="11" textAnchor="middle" fill="var(--ink-2)">Refinería</text>
      {!placed.length && <text x={cx} y={H - 10} fontSize="11" textAnchor="middle" fill="var(--ink-3)">Asigna una ciudad para ubicar al proveedor</text>}
    </svg>
  );
}

/* Precios: lo pagado en cada OC frente al costo de catálogo (OBSERVADO) y alternativos de la familia (HIPOTÉTICO) */
function PriceCompare({ code, setCode, go, active, onPickSupplier }) {
  const spare = findSpare(code) ?? SPARES[0];
  const pos = spare.orders;
  const { data: alt } = useApi(`/api/materials/${spare.code}/suppliers`);
  const options = SPARES.filter((s) => s.supplier === active || s.orders.some((o) => o.supplier_id === active));
  const maxP = Math.max(spare.cost ?? 0, ...pos.map((o) => o.unit_price_cop ?? 0), 1);
  return (
    <section className="sec compare">
      <h3 className="sec-title">Precio pagado por OC
        <Info title="Precio pagado por OC">Cada fila es una orden de compra real del material (hoja Compras): precio unitario pagado y su diferencia con el costo de referencia del catálogo. En el Excel cada material se compró siempre al mismo proveedor, así que no hay cotizaciones de otros proveedores para comparar.</Info>
        <span className="end">{pos.length} OC</span>
      </h3>
      <select className="select-mini cmp-select" value={spare.code} onChange={(e) => setCode(e.target.value)} aria-label="Material">
        {(options.length ? options : SPARES).map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}
      </select>
      <div className="cmp-ref">Costo de catálogo <b>{money(spare.cost)}</b> por {spare.unit}</div>
      <div className="cmp-rows">
        {pos.length === 0 && <div className="t-label" style={{ padding: '8px 0' }}>Sin órdenes de compra para este material.</div>}
        {[...pos].reverse().slice(0, 8).map((o) => {
          const diff = spare.cost ? o.unit_price_cop / spare.cost - 1 : null;
          return (
            <div key={o.po_id} className="cmp-row">
              <div className="who">
                <b>{o.po_id} <span style={{ fontWeight: 450, color: 'var(--ink-2)' }}>· {o.supplier_id}</span></b>
                <span className="t-label">{fmtDate(o.issued_on)}, {num(o.ordered_qty)} {spare.unit}{o.status === 'Abierta' ? ', abierta' : ''}</span>
              </div>
              <div className="cmp-num">
                <b className="num">{money(o.unit_price_cop)}</b>
                {diff != null && <small className={`num ${diff > 0 ? 'bad' : 'good'}`}>{diff > 0 ? '+' : ''}{num(diff * 100, 1)} %</small>}
              </div>
              <span className="price-bar" title="Precio relativo"><i style={{ width: `${(o.unit_price_cop / maxP) * 100}%` }} /></span>
            </div>
          );
        })}
      </div>

      <h3 className="sec-title" style={{ marginTop: 18 }}>Proveedores alternativos <LabelChip label="HIPOTÉTICO" />
        <Info title="Proveedores alternativos">Proveedores que ya surtieron la misma familia ({spare.family}) en la hoja Compras: candidatos si el habitual no tiene el material. Su lead time es el que tuvieron en esa familia. El Excel no dice si pueden surtir este material ni a qué precio, por eso el precio queda como no disponible.</Info>
      </h3>
      <div className="cmp-rows">
        {alt && [alt.habitual, ...alt.alternatives.slice(0, 4)].map((a) => (
          <button key={a.supplier_id} className={`cmp-row${a.supplier_id === active ? ' on' : ''}`} onClick={() => onPickSupplier(a.supplier_id)} title={a.note}>
            <div className="who">
              <b>{a.supplier_id}</b>
              <span className="tags">{a.role === 'habitual' ? <i className="tg">Habitual</i> : <i className="tg">{num(a.family_orders)} OC en la familia</i>}</span>
            </div>
            <div className="cmp-num">
              <b className="num">{a.lead_time_p50_days != null ? `${num(a.lead_time_p50_days)} d` : '—'}</b>
              <small className="num">P90 {a.lead_time_p90_days != null ? `${num(a.lead_time_p90_days)} d` : '—'}</small>
            </div>
            <span className="num lead">{a.score != null ? num(a.score) : '—'}</span>
          </button>
        ))}
        {!alt && <div className="t-label">Cargando…</div>}
      </div>
      <div className="cmp-foot">
        <span>Lead time P50 y P90; a la derecha, la puntuación del proveedor. Precio alternativo: no disponible.</span>
        <button className="link" onClick={() => go({ page: 'inventario', spare: spare.code })}>Ver {spare.code} en inventario <ArrowUpRight size={13} /></button>
      </div>
    </section>
  );
}

function SupplierSheet({ s, go, tab, setTab, code, setCode, onPickSupplier, cities, setCity }) {
  const st = scoreState(s.score);
  const rank = RANK.indexOf(s.id) + 1;
  const g = geo(cities[s.id]);
  const mats = SPARES.filter((x) => x.supplier === s.id);
  return (
    <aside className="sheet docked prov-sheet" aria-label={`Ficha de ${s.name}`}>
      <div className="sheet-head">
        <div className="titles">
          <div className="tag">Proveedor, {s.families.join(', ').toLowerCase()}</div>
          <h2>{s.name}</h2>
          <span className="state"><i className={`dot ${st.key}`} />{st.label}</span>
          <div className="seg prov-tabs" role="tablist" aria-label="Vista">
            <button role="tab" aria-selected={tab === 'ficha'} className={tab === 'ficha' ? 'on' : ''} onClick={() => setTab('ficha')}>Ficha</button>
            <button role="tab" aria-selected={tab === 'precios'} className={tab === 'precios' ? 'on' : ''} onClick={() => setTab('precios')}>Precios y alternativos</button>
          </div>
        </div>
      </div>
      <div className="sheet-body" key={tab}>
        {tab === 'precios' ? <PriceCompare code={code} setCode={setCode} go={go} active={s.id} onPickSupplier={onPickSupplier} /> : <>
        <section className="sec">
          <h3 className="sec-title">Puntuación general <LabelChip label="CALCULADO" />
            <Info title="Cómo se calcula">{SUPPLIER_SCORE_DEF}.</Info>
            <span className="end">{rank ? `#${rank} de ${SUPPLIERS_INFO.length}` : ''}</span>
          </h3>
          <div className="score-block">
            <ScoreRing value={s.score} size={84} stroke={7} />
            <div className="score-parts">
              {SCORE_WEIGHTS.map((c) => (
                <div key={c.id} className="sp-row" title={PART_LABEL[c.id]}>
                  <span>{c.label} <small>{num(c.w * 100)} %</small></span>
                  <Meter value={s.parts[c.id] == null ? 0 : Math.round(s.parts[c.id])} width={72} />
                  <b className="num">{s.parts[c.id] == null ? '—' : Math.round(s.parts[c.id])}</b>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec">
          <h3 className="sec-title">Tiempos de espera <Info title="Tiempos de espera">De las OC recibidas: lead time = recepción − emisión; a tiempo = recibida en o antes de la fecha prometida; retraso = recepción − fecha prometida (mediana; negativo es antes).</Info></h3>
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div><dt>Plazo típico</dt><dd>{s.leadP50 != null ? `${num(s.leadP50, s.leadP50 % 1 ? 1 : 0)} días` : '—'}</dd><dd><small>P50 de {s.ordersReceived} OC recibidas</small></dd></div>
            <div><dt>Peor caso</dt><dd>{s.leadP90 != null ? `${num(s.leadP90)} días` : '—'}</dd><dd><small>percentil 90</small></dd></div>
            <div><dt>Entregas a tiempo</dt><dd>{pct(s.onTime)}</dd><dd><small>retraso mediano {num(s.delay, 1)} días</small></dd></div>
            <div><dt>Órdenes</dt><dd>{s.orders}</dd><dd><small>{s.ordersOpen ? `${s.ordersOpen} abiertas${s.nextPromised ? `, próxima ${fmtDate(s.nextPromised)}` : ''}` : 'ninguna abierta'}</small></dd></div>
            <div><dt>Precio vs. catálogo</dt><dd>{signedPct(s.priceVs)}</dd><dd><small>mediana de lo pagado</small></dd></div>
            <div><dt>Compras totales</dt><dd>{cop(s.spend)}</dd><dd><small>{fmtDate(s.firstOrder)} – {fmtDate(s.lastOrder)}</small></dd></div>
          </dl>
        </section>

        <section className="sec">
          <h3 className="sec-title">Plazo por familia</h3>
          <div className="fam-rows">
            {s.byFamily.map((f) => (
              <div key={f.family} className="fam-row">
                <span>{f.family}</span><small>{f.orders} OC</small>
                <b className="num">{f.lead_time_p50_days != null ? `${num(f.lead_time_p50_days)} d` : '—'}</b>
                <small className="num">P90 {f.lead_time_p90_days != null ? `${num(f.lead_time_p90_days)} d` : '—'}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="sec">
          <h3 className="sec-title">Ubicación y distancia {g && <LabelChip label="HIPOTÉTICO" />}
            <Info title="Ubicación">El Excel no trae la ubicación de los proveedores (sus ids están anonimizados). Puedes asignar una ciudad como supuesto para estimar la distancia por carretera (línea recta × 1,3); queda guardada solo en este navegador y rotulada HIPOTÉTICO.</Info>
          </h3>
          <dl className="kv-grid kv" style={{ margin: '0 0 8px' }}>
            <div>
              <dt>Sede</dt>
              <dd>
                <select className="select-mini" value={cities[s.id] ?? ''} onChange={(e) => setCity(s.id, e.target.value || null)} aria-label="Ciudad supuesta">
                  <option value="">No disponible en los datos</option>
                  {Object.keys(CITIES).map((c) => <option key={c} value={c}>{c} (supuesto)</option>)}
                </select>
              </dd>
            </div>
            <div><dt>Distancia a la refinería</dt>{g ? <><dd>{km(g.roadKm)} <small>por carretera</small></dd><dd><small>{km(g.distanceKm)} en línea recta</small></dd></> : <dd className="m-null"><MapPin size={12} /> Sin ubicación</dd>}</div>
          </dl>
          <ProximityMap active={s.id} onPick={onPickSupplier} cities={cities} />
        </section>

        <section className="sec">
          <h3 className="sec-title">Materiales que surte <span className="end">{mats.length}</span></h3>
          <div className="offers">
            {mats.map((o) => (
              <button key={o.code} className="offer" onClick={() => { setCode(o.code); setTab('precios'); }} title="Ver precios pagados">
                <div className="o-main">
                  <b>{o.name}</b>
                  <small>{o.code}, clase {o.cls}{o.equipmentId ? `, ${o.equipmentId}` : ''}</small>
                </div>
                <div className="o-num">
                  <b className="num">{money(o.cost)}</b>
                  <small className="num">{o.lead != null ? `${num(o.lead)} días` : '—'}</small>
                </div>
                <div className={`o-cmp ${o.action === 'order' ? 'bad' : ''}`}>{o.action ? ACTION_TXT[o.action] : 'Sin datos'}</div>
              </button>
            ))}
          </div>
          <button className="link" style={{ marginTop: 10, fontSize: 13 }} onClick={() => go({ page: 'inventario' })}>Ir al inventario <ArrowUpRight size={13} /></button>
        </section>
        </>}
      </div>
    </aside>
  );
}

export default function Proveedores({ go, focus }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ id: 'score', dir: 1 });
  const [family, setFamily] = useState('');
  const [active, setActive] = useState(findSupplier(focus.supplier) ? focus.supplier : RANK[0]);
  const [code, setCode] = useState(null);
  const [tab, setTab] = useState('ficha');
  const [cities, setCities] = useState(loadCities);
  const searchRef = useRef();

  useEffect(() => { if (findSupplier(focus.supplier)) setActive(focus.supplier); }, [focus.supplier]);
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
      .filter((s) => (!family || s.families.includes(family)) && tokens.every((t) => norm([s.id, ...s.families, ...s.materials, ...s.materials.map((m) => findSpare(m)?.name)].join(' ')).includes(t)))
      .sort((a, b) => (by.get(a) - by.get(b)) * sort.dir);
  }, [q, sort, family]);

  const current = findSupplier(active) ?? rows[0] ?? SUPPLIERS_INFO[0];
  const firstMat = SPARES.find((x) => x.supplier === current.id && x.orders.length) ?? SPARES.find((x) => x.supplier === current.id);
  const compareCode = code ?? firstMat?.code ?? SPARES[0].code;
  const pick = (id) => { setActive(id); setCode(null); go({ page: 'proveedores', supplier: id }); };
  const toggleSort = (id) => setSort((s) => ({ id, dir: s.id === id ? -s.dir : 1 }));
  const setCity = (id, city) => setCities((c) => {
    const next = { ...c };
    if (city) next[id] = city; else delete next[id];
    localStorage.setItem(CITY_KEY, JSON.stringify(next));
    return next;
  });
  const open = ORDERS.filter((o) => o.status === 'Abierta').length;

  return (
    <div className="inv prov">
      <div className="page-title">
        <h1 className="t-display">Proveedores</h1>
        <span className="prov-info"><Info title="De dónde salen estas cifras">Todo se calcula de las {ORDERS.length} órdenes de compra del Excel del reto (hoja Compras) y del catálogo: plazos, cumplimiento, retrasos y precios pagados (CALCULADO). El Excel no trae ubicación, certificaciones ni cotizaciones de otros proveedores: la ubicación se puede asignar como supuesto y los alternativos por familia van rotulados HIPOTÉTICO.</Info></span>
        <span className="t-sub" style={{ paddingBottom: 3 }}>
          {SUPPLIERS_INFO.length} proveedores, {ORDERS.length} órdenes de compra, {open} abiertas
        </span>
      </div>

      <div className="inv-tools">
        <div className="search">
          <Search size={16} />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Proveedor, familia o material, por ejemplo PV-05 o rodamiento" />
          {q ? <button className="clear icon-btn" style={{ width: 26, height: 26, right: 8 }} onClick={() => setQ('')} aria-label="Limpiar"><X size={14} /></button> : <span className="kbd">F</span>}
        </div>
        <div className="chips" role="group" aria-label="Ordenar por">
          {SORTS.map((x) => (
            <button key={x.id} className={`chip${sort.id === x.id ? ' on' : ''}`} onClick={() => toggleSort(x.id)}>
              {x.label} {sort.id === x.id && (sort.dir > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
            </button>
          ))}
        </div>
        <select className="select-mini" value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Familia" style={{ marginLeft: 'auto' }}>
          <option value="">Todas las familias</option>
          {FAMILIES.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      <div className="inv-body prov-body">
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th onClick={() => toggleSort('score')}>Proveedor</th>
                <th className="r">OC</th>
                <th className="r" onClick={() => toggleSort('lead')}>Plazo típico</th>
                <th className="r" onClick={() => toggleSort('onTime')}>A tiempo</th>
                <th className="r" onClick={() => toggleSort('price')}>Precio vs. catálogo</th>
                <th className="r">Materiales</th>
                <th className="r" onClick={() => toggleSort('score')}>Puntuación</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const st = scoreState(s.score);
                return (
                  <tr key={s.id} className={current.id === s.id ? 'on' : ''} onClick={() => pick(s.id)}>
                    <td><div style={{ fontWeight: 560 }}>{s.name}{cities[s.id] && <span className="t-label">, {cities[s.id]}*</span>}</div><div className="t-label fams" title={s.families.join(', ')}>{s.families.join(', ')}</div></td>
                    <td className="r">{s.orders}<div className="t-label">{s.ordersOpen} abiertas</div></td>
                    <td className="r">{s.leadP50 != null ? `${num(s.leadP50, s.leadP50 % 1 ? 1 : 0)} d` : '—'}<div className="t-label">P90 {num(s.leadP90)} d</div></td>
                    <td className="r">{pct(s.onTime)}<div className="t-label">retraso {num(s.delay, 1)} d</div></td>
                    <td className="r" style={{ color: s.priceVs > 0.02 ? '#c26a00' : s.priceVs < 0 ? 'var(--green-ink)' : undefined }}>{signedPct(s.priceVs)}</td>
                    <td className="r">{s.materials.length}</td>
                    <td className="r">
                      <span className="score-cell"><ScoreRing value={s.score} size={34} stroke={4} /><span className="state" style={{ fontSize: 12.5 }}><i className={`dot ${st.key}`} />{st.label}</span></span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <div className="t-sub" style={{ padding: 40, textAlign: 'center' }}>Ningún proveedor coincide. Cambia la búsqueda o la familia.</div>}
        </div>
        <SupplierSheet s={current} go={go} tab={tab} setTab={setTab} code={compareCode} setCode={setCode} onPickSupplier={pick} cities={cities} setCity={setCity} />
      </div>
    </div>
  );
}
