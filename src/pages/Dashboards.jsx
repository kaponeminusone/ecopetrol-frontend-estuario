import { useMemo, useState } from 'react';
import { ComposedChart, AreaChart, LineChart, Area, Line, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowUpRight, Check, Download } from 'lucide-react';
import { DASHBOARD, SPARES, SUPPLIERS_INFO, OPPORTUNITIES, OPP_TOTALS, OPP_TXT, ACTION_TXT, TEST_PERIOD, AS_OF, RUN } from '../data';
import { useApi } from '../api/hooks';
import { url } from '../api/client';
import { num, pct, cop, fmtMonth, fmtDate, LabelChip } from '../components/ui';
import { PendingData } from '../components/charts';
import Info from '../components/Info';
import { FichaCtx, FichaLink, FichaColumn, Note, Formula } from '../components/Fichas';

/* Panel de resultados del análisis RDOP. Todas las cifras vienen del backend (results/ de la corrida):
   /api/dashboard, /api/policies/*, /api/validation/*, /api/opportunities, /api/recommendations, /api/suppliers. */

const AXIS = { fill: '#a1a1a6', fontSize: 11.5 };
const C = { P0_obs: '#48484a', P0_sim: '#a1a1a6', P1: '#86cf9d', P2: '#2fb05a', bad: '#c26a00' };
const SC = [
  { id: 'P0_obs', short: 'P0 obs.', name: 'Política actual, observada' },
  { id: 'P0_sim', short: 'P0 sim.', name: 'Política actual, simulada' },
  { id: 'P1', short: 'P1', name: 'Estadística' },
  { id: 'P2', short: 'P2', name: 'Predictiva' },
];
const scOf = (cmp, id) => cmp?.scenarios.find((s) => s.scenario === id);
const kpiOf = (cmp, id, key) => scOf(cmp, id)?.kpis[key];
const valOf = (cmp, id, key) => kpiOf(cmp, id, key)?.value ?? null;
const sum = (xs) => xs.reduce((a, b) => a + (b ?? 0), 0);
const mon = (ym) => fmtMonth(ym).split(' ')[0];
// Eje compacto en COP: 4,8 mil M · 350 M
const axisCop = (v) => (Math.abs(v) >= 1e9 ? `${num(v / 1e9, 1)} mil M` : `${num(v / 1e6)} M`);

const fmtKind = (kind, v) => {
  if (v == null) return '—';
  if (kind === 'cop') return cop(v);
  if (kind === 'pct') return pct(v, 1);
  if (kind === 'months') return `${num(v, 1)} meses`;
  return num(v);
};
const fmtDelta = (kind, d) => {
  if (d == null) return '—';
  const s = d > 0 ? '+' : d < 0 ? '−' : '±';
  const a = Math.abs(d);
  if (kind === 'cop') return a === 0 ? '±0' : cop(d, { sign: true });
  if (kind === 'pct') return `${s}${num(a * 100, 1)} pp`;
  if (kind === 'months') return `${s}${num(a, 1)} m`;
  return `${s}${num(a)}`;
};
const goodness = (better, d) => (d == null || d === 0 || !better ? 'flat' : (better === 'low' ? d < 0 : d > 0) ? 'good' : 'bad');

const MODEL_NAMES = {
  lightgbm: 'LightGBM', p2_selected: 'P2, selección por patrón', p1_selected: 'P1, selección por patrón', croston: 'Croston', tsb: 'TSB', sba: 'SBA',
  mean_12m: 'Promedio 12 meses', mean_24m: 'Promedio 24 meses', seasonal_naive: 'Mismo mes del año anterior',
};

function Tip({ active, payload, label, kind, title }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="h"><span>{title ? title(label, payload) : fmtMonth(label, true)}</span></div>
      {payload.filter((p) => p.value != null).map((p) => (
        <div key={p.dataKey} className="r"><i style={{ background: p.color || p.stroke }} />{SC.find((s) => s.id === p.dataKey)?.name ?? p.name}<b>{fmtKind(kind, p.value)}</b></div>
      ))}
    </div>
  );
}

function Kpi({ label, info, value, delta, tone, onClick, children }) {
  return (
    <div className={`kpi${onClick ? ' click' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className="kpi-l">{label} {info && <Info title={label}>{info}</Info>}</div>
      <div className="kpi-row">
        <div className="kpi-v num">{value}</div>
        <div className="kpi-viz">{children}</div>
      </div>
      {delta && <div className={`kpi-d${tone === 'neutral' ? ' neutral' : tone === 'bad' ? ' bad' : ''}`}>{delta}</div>}
    </div>
  );
}

function Spark({ data, keys, height = 34 }) {
  return (
    <div style={{ height, width: 110 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
          {keys.map((k) => <Line key={k.key} dataKey={k.key} stroke={k.color} strokeWidth={1.8} strokeDasharray={k.dash} dot={false} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ScenarioLegend({ ids = ['P0_obs', 'P0_sim', 'P1', 'P2'], hidden, onToggle, compact }) {
  return (
    <div className={`legend sc-legend${compact ? ' compact' : ''}`}>
      {SC.filter((s) => ids.includes(s.id)).map((s) => (
        <button key={s.id} className={hidden?.has(s.id) ? 'off' : ''} onClick={onToggle ? () => onToggle(s.id) : undefined} disabled={!onToggle}>
          <i className={s.id === 'P0_obs' ? 'ring' : ''} style={{ background: s.id === 'P0_obs' ? 'transparent' : C[s.id], borderColor: C[s.id] }} />{s.short} <small>{s.name.replace('Política actual, ', '')}</small>
        </button>
      ))}
    </div>
  );
}

const Loading = ({ error }) => <div className="chart-ph">{error ? `No se pudo cargar: ${error.message}` : 'Cargando…'}</div>;

/* ======================= Fichas explicativas (texto con cifras de la corrida) ======================= */
function buildFichas({ all, ab }) {
  const ab2 = valOf(ab, 'P2', 'capital_released_avg');
  const ab1 = valOf(ab, 'P1', 'capital_released_avg');
  const all2 = valOf(all, 'P2', 'capital_released_avg');
  const eng = all?.engine_check;
  return {
    escenarios: {
      title: 'Qué son P0, P1 y P2',
      body: <>
        <p>Los tres escenarios recorren los mismos 12 meses de prueba ({fmtMonth(TEST_PERIOD.start, true)} a {fmtMonth(TEST_PERIOD.end, true)}) con la <b>misma demanda observada</b>, el mismo stock inicial y el mismo motor. Solo cambia la regla de compra.</p>
        <p><b>P0, política actual.</b> Punto de pedido y stock máximo históricos (regla ADIN de la Guía: <Formula>PP = TE × RCA / 360</Formula>, <Formula>SM = RCA × horizonte</Formula>). <i>Observada</i> son los datos reales del Excel; <i>simulada</i> es el motor aplicando esa regla.</p>
        <p><b>P1, estadística.</b> Pronóstico por material con el mejor método clásico (promedios, Croston, SBA, TSB) y lead time real de Compras para fijar <Formula>s</Formula> y <Formula>S</Formula>.</p>
        <p><b>P2, predictiva.</b> Parte de P1 y suma un modelo LightGBM que aprende de todos los materiales a la vez, con cuantiles para el punto de pedido y re-planificación mensual.</p>
        <p>Por qué comparamos contra la simulada: ver <FichaLink id="p0sim">P0 simulada</FichaLink>.</p>
      </>,
    },
    p0sim: {
      title: 'Por qué se compara contra P0 simulada',
      body: <>
        <p>Si P1 y P2 se compararan con los datos reales, parte de la diferencia vendría del motor y no de la política. Por eso la política actual se vuelve a correr en el mismo motor y la comparación es <b>P0 simulada frente a P1/P2</b>.</p>
        <p>P0 observada sirve para comprobar que el motor es creíble: la simulada debe reproducirla con menos de 10 % de error.</p>
        {eng && <p>En esta corrida: capital promedio con {num(eng.capital_avg_error_pct, 1)} % de error y servicio con {num(eng.fill_rate_value_error_pp, 1)} pp. {eng.passed ? 'Pasa la validación.' : 'No pasa la validación.'}</p>}
        <p>«Cambio frente a P0 simulada» = valor de P1 o P2 − valor de P0 simulada. En capital, el <b>capital liberado</b> es lo contrario: <Formula>Capital P0 sim − Capital Px</Formula>.</p>
      </>,
    },
    clases: {
      title: 'Clases A a E y servicio crítico',
      body: <>
        <p>Según la hoja Guía del Excel del reto:</p>
        <ul>
          <li><b>A</b>, disponibilidad operativa (crítico operativo).</li>
          <li><b>B</b>, seguridad de procesos (crítico de proceso).</li>
          <li><b>C</b>, alta rotación. A, B y C tienen reposición permanente.</li>
          <li><b>D</b>, compra a solicitud programada (mantenimiento) y <b>E</b>, compra para parada. Sin punto de pedido permanente.</li>
        </ul>
        <p>La Guía pide no degradar A/B automáticamente y que todo cambio A/B pase por revisión técnica. Por eso el <b>servicio crítico A/B</b> se mide aparte: es el fill rate valorizado calculado solo con materiales A y B.</p>
        <p>Una <b>ruptura A/B</b> es un material-mes A/B con faltante. Ver <FichaLink id="servicio">cómo se mide el servicio</FichaLink>.</p>
      </>,
    },
    servicio: {
      title: 'Cómo se mide el servicio',
      body: <>
        <p><b>Fill rate valorizado</b>: <Formula>Σ servido × costo / Σ demanda × costo</Formula>. Se agrega en pesos porque no se pueden sumar unidades distintas (piezas, kits, metros).</p>
        <p><b>Líneas completas</b>: porcentaje de material-mes con demanda que se atendieron completos.</p>
        <p><b>Faltante</b>: demanda − consumo del mes. No se arrastra al mes siguiente (regla de la Guía), así que cuenta como venta perdida.</p>
        <p>Las horas de paro y su costo no están en los datos: la Guía excluye pérdidas por paradas. Por eso se mide el efecto en lo que sí está, los faltantes de repuestos críticos.</p>
      </>,
    },
    capital: {
      title: 'Capital en bodega, en tránsito y de cierre',
      body: <>
        <p><b>Capital en bodega (mes)</b>: <Formula>Σ stock final × costo unitario</Formula>. El costo es el de referencia del catálogo, constante en todo el período (supuesto declarado).</p>
        <p><b>Promedio</b>: media de los 12 meses de prueba. <b>Bodega de cierre</b>: el valor a nov 2026.</p>
        <p><b>En tránsito</b>: <Formula>Σ unidades en OC abiertas × costo</Formula>. Se reporta aparte porque aún no está en bodega.</p>
        <p><b>Capital liberado</b> tiene dos lecturas: la trayectoria (P1/P2 parten del mismo stock y solo compran distinto, sin liquidar nada) y el <FichaLink id="excedente">excedente identificable</FichaLink>, que es potencial y no realizado.</p>
      </>,
    },
    excedente: {
      title: 'Excedente de cierre: metodología',
      body: <>
        <p><b>Clases A, B y C</b>: <Formula>máx(0, stock físico − S de P1) × costo</Formula>. Se mide contra P1 y no contra P2 para no depender del modelo predictivo.</p>
        <p><b>Clases D y E</b>: stock que no está asignado a ningún plan de mantenimiento o parada pendiente.</p>
        <p>Es la misma cifra en los cuatro escenarios cuando el stock de cierre es igual; los excedentes A/B se muestran pero no se proponen reducir sin aprobación técnica.</p>
      </>,
    },
    ab: {
      title: 'Por qué en A/B el capital sube',
      body: <>
        <p>En los materiales críticos P1 y P2 <b>invierten más</b> que la política actual: {ab1 != null && <>P1 {cop(-ab1)}</>}{ab2 != null && <> y P2 {cop(-ab2)} de capital promedio adicional</>}.</p>
        <p>A cambio, bajan las rupturas A/B de {num(valOf(ab, 'P0_sim', 'stockouts_ab'))} a {num(valOf(ab, 'P1', 'stockouts_ab'))} (P1) y {num(valOf(ab, 'P2', 'stockouts_ab'))} (P2). El nivel de servicio objetivo se eligió en la validación interna con la regla: el de menor capital cuyo servicio A/B no sea peor que el de P0.</p>
        {all2 != null && <p>En el total, P2 libera {cop(all2)} de capital promedio: el ahorro sale sobre todo de C, D y E.</p>}
        <p>Ver la <b>frontera capital frente a servicio</b> en esta misma pestaña.</p>
      </>,
    },
    proxies: {
      title: 'Indicadores proxy de compras',
      body: <>
        <p>El Excel no marca qué compras fueron urgentes ni cuáles sobraron, así que se usan aproximaciones rotuladas como proxy:</p>
        <p><b>Compras urgentes</b>: OC emitidas en un mes en que el mismo material tuvo faltante.</p>
        <p><b>Órdenes innecesarias</b>: recepciones que dejan el stock por encima del máximo de la política (SM en P0, S en P1 y P2). Solo para clases A, B y C.</p>
      </>,
    },
    oportunidades: {
      title: 'Tipos de oportunidad',
      body: <>
        <p>Se calculan sobre el estado real al cierre de nov 2026, con P1 reajustado con todos los datos.</p>
        <p><b>Exceso</b>: excedente mayor que cero (<FichaLink id="excedente">metodología</FichaLink>). <b>Sin movimiento</b>: stock y ningún consumo en 6 meses. <b>OC innecesaria</b>: OC abierta que deja la posición sobre S de P1. <b>Riesgo de ruptura A/B</b>: probabilidad mayor a 5 % de que la demanda durante el lead time supere la posición.</p>
        <p>Un material puede tener exceso y sin movimiento a la vez: <b>los importes por tipo no se suman</b>.</p>
      </>,
    },
    importes: {
      title: 'Por qué no coinciden los importes',
      body: <>
        <p>Hay tres cifras de dinero que miden cosas distintas:</p>
        <p><b>Capital liberado</b> (Comparación): diferencia de trayectorias en los 12 meses de prueba, sin vender ni reubicar nada. Es lo que habría pasado.</p>
        <p><b>Oportunidades</b>: lo que hoy está por encima de lo necesario. Es potencial, depende de que alguien decida reubicar o liquidar.</p>
        <p><b>Compras sugeridas</b>: lo que conviene pedir al {fmtDate(AS_OF)}.</p>
      </>,
    },
    limites: {
      title: 'Lo que los datos no traen',
      body: <>
        <ul>
          <li>Historial de fallas, horas de operación y sensores: sin probabilidad de falla ni salud del equipo.</li>
          <li>Costo de parada y horas de paro: el lucro cesante queda pendiente.</li>
          <li>Relación material → unidad de proceso de la refinería: los equipos del Excel son ficticios.</li>
          <li>Ubicación y cotizaciones de proveedores.</li>
        </ul>
        <PendingData ids={['survival', 'lost_profit']} title="Módulos pendientes de datos" />
      </>,
    },
  };
}

/* ======================= Resumen ======================= */
function ShortageCard({ ab, fichaGo }) {
  const [withP1, setWithP1] = useState(false);
  const [metric, setMetric] = useState('count');
  if (!ab) return <section className="card"><Loading /></section>;
  const ids = withP1 ? ['P0_sim', 'P1', 'P2'] : ['P0_sim', 'P2'];
  const rows = ids.map((id) => scOf(ab, id));
  const months = rows[0].monthly.map((m) => m.month);
  const maxV = Math.max(1, ...rows.flatMap((r) => r.monthly.map((m) => m.shortage_value)));
  let same = 0;
  while (same < months.length && rows.every((r) => r.monthly[same].stockouts_ab === rows[0].monthly[same].stockouts_ab && r.monthly[same].shortage_value === rows[0].monthly[same].shortage_value)) same += 1;
  const tot = (r) => ({ n: sum(r.monthly.map((m) => m.stockouts_ab)), v: sum(r.monthly.map((m) => m.shortage_value)) });
  const t0 = tot(rows[0]);
  const t2 = tot(rows[rows.length - 1]);
  const NAMES = { P0_sim: 'Actual (reactiva)', P1: 'Estadística (P1)', P2: 'Predictiva (P2)' };
  return (
    <section className="card shortage">
      <div className="card-head">
        <div>
          <h3>Faltantes de repuestos críticos, reactivo frente a predictivo
            <Info title="Faltantes de repuestos críticos">Cada punto es una <b>ruptura A/B</b>: un mes en que un repuesto clase A (disponibilidad operativa) o B (seguridad de procesos) no alcanzó para la demanda, es decir, un equipo crítico que pudo quedar esperando repuesto. El color de la celda es el valor no atendido. Actual = política vigente corrida en el mismo motor (P0 simulada).</Info>
          </h3>
          <p>Materiales A/B, {fmtMonth(TEST_PERIOD.start)} a {fmtMonth(TEST_PERIOD.end)}. Las horas de paro no están en los datos.</p>
        </div>
        <div className="end">
          <div className="seg">
            <button className={metric === 'count' ? 'on' : ''} onClick={() => setMetric('count')}>Rupturas</button>
            <button className={metric === 'value' ? 'on' : ''} onClick={() => setMetric('value')}>Valor</button>
          </div>
          <label className="check-mini"><input type="checkbox" checked={withP1} onChange={(e) => setWithP1(e.target.checked)} /> P1</label>
        </div>
      </div>
      <div className="pm" style={{ '--n': months.length }}>
        <span />
        {months.map((m, i) => <span key={m} className={`pm-m${i < same ? ' eq' : ''}`}>{mon(m)}</span>)}
        <span className="pm-m tot">Total</span>
        {rows.map((r) => {
          const t = tot(r);
          return [
            <span key={`${r.scenario}-n`} className="pm-n"><i style={{ background: C[r.scenario] }} />{NAMES[r.scenario]}</span>,
            ...r.monthly.map((m) => (
              <span key={`${r.scenario}-${m.month}`} className="pm-cell" title={`${fmtMonth(m.month, true)}: ${m.stockouts_ab} rupturas A/B, ${cop(m.shortage_value)} sin atender de ${cop(m.demand_value)} demandados`}
                style={{ background: m.shortage_value > 0 ? `rgba(255,149,0,${0.1 + 0.55 * (m.shortage_value / maxV)})` : undefined }}>
                {metric === 'count'
                  ? Array.from({ length: m.stockouts_ab }, (_, k) => <i key={k} className="pm-dot" />)
                  : m.shortage_value > 0 && <small>{cop(m.shortage_value).replace('$ ', '')}</small>}
              </span>
            )),
            <span key={`${r.scenario}-t`} className="pm-tot"><b>{metric === 'count' ? t.n : cop(t.v)}</b></span>,
          ];
        })}
      </div>
      <div className="pm-foot">
        {same > 0 && <span className="t-label">{same === 1 ? mon(months[0]) : `${mon(months[0])}–${mon(months[same - 1])}`}: iguales, todas parten del mismo stock y lo pedido con la nueva regla aún no llega.</span>}
        <span className="pm-sum">
          <b>{t0.n} → {t2.n}</b> rupturas
          <span className="sep" />
          <b>{cop(t0.v)} → {cop(t2.v)}</b> sin atender
          <button className="link" onClick={() => fichaGo('servicio')}>Cómo se mide</button>
        </span>
      </div>
    </section>
  );
}

function InventoryCard({ all, ab, fichaGo }) {
  const [group, setGroup] = useState('ALL');
  const cmp = group === 'AB' ? ab : all;
  if (!cmp) return <section className="card"><Loading /></section>;
  const data = scOf(cmp, 'P0_sim').monthly.map((m, i) => ({
    month: m.month, P0_obs: scOf(cmp, 'P0_obs').monthly[i].capital, P0_sim: m.capital, P1: scOf(cmp, 'P1').monthly[i].capital, P2: scOf(cmp, 'P2').monthly[i].capital,
  }));
  const r2 = valOf(cmp, 'P2', 'capital_released_avg');
  const r2e = valOf(cmp, 'P2', 'capital_released_end');
  const r1 = valOf(cmp, 'P1', 'capital_released_avg');
  const inv = r2 != null && r2 < 0;
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Impacto en inventarios
            <Info title="Impacto en inventarios">Capital en bodega mes a mes (<Formula>Σ stock final × costo</Formula>). Gris: política actual simulada. Verde: predictiva P2. Capital liberado = capital de P0 simulada − capital de P2, promedio de los 12 meses. Es una trayectoria simulada: no supone vender ni reubicar stock.</Info>
          </h3>
          <p>Capital en bodega, {group === 'AB' ? 'materiales críticos A/B' : 'todas las clases'}</p>
        </div>
        <div className="end">
          <div className="seg">
            <button className={group === 'ALL' ? 'on' : ''} onClick={() => setGroup('ALL')}>Todo</button>
            <button className={group === 'AB' ? 'on' : ''} onClick={() => setGroup('AB')}>A/B</button>
          </div>
        </div>
      </div>
      <div className="inv-stats">
        <div><small>{inv ? 'Inversión adicional P2' : 'Capital liberado P2'}</small><b className={inv ? 'bad' : 'good'}>{cop(Math.abs(r2 ?? 0))}</b><small>promedio; {cop(r2e, { sign: true })} al cierre</small></div>
        <div><small>P1</small><b>{cop(r1, { sign: true })}</b><small>promedio</small></div>
        <LabelChip label="SIMULACIÓN" />
      </div>
      {inv && <p className="t-label inv-note">En A/B la política predictiva compra más para cubrir el servicio. <button className="link" onClick={() => fichaGo('ab')}>Por qué</button></p>}
      <div className="chart" style={{ minHeight: 150 }}>
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#f0f0f3" vertical={false} />
            <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={mon} interval={1} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={64} tickFormatter={axisCop} domain={['auto', 'auto']} />
            <Tooltip content={<Tip kind="cop" />} cursor={{ stroke: '#d1d1d6' }} />
            <Area dataKey="P0_sim" stroke="#c7c7cc" strokeWidth={2} fill="#d1d1d6" fillOpacity={0.3} isAnimationActive={false} />
            <Line dataKey="P1" stroke={C.P1} strokeWidth={1.6} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
            <Area dataKey="P2" stroke={C.P2} strokeWidth={2.4} fill={C.P2} fillOpacity={0.1} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function SupplierCard({ go }) {
  const rows = [...SUPPLIERS_INFO].filter((s) => s.leadP50 != null).sort((a, b) => a.leadP50 - b.leadP50);
  const max = Math.max(...rows.map((s) => s.leadP90 ?? s.leadP50));
  const ticks = [0, 50, 100, 150, 200, 250, 300].filter((t) => t <= max);
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Tiempo de respuesta de proveedores
            <Info title="Tiempo de respuesta">Lead time = fecha de recepción − fecha de emisión, de las OC recibidas (hoja Compras). El punto es la mediana (P50, plazo típico) y la barra llega al percentil 90 (peor caso habitual). A la derecha, el porcentaje de OC recibidas en o antes de la fecha prometida.</Info>
          </h3>
          <p>Días desde la emisión de la OC hasta la recepción</p>
        </div>
        <div className="end"><div className="legend"><span><i style={{ background: 'var(--ink)', width: 8, height: 8, borderRadius: 4 }} />P50</span><span><i className="band" style={{ background: '#d1d1d6', width: 18 }} />hasta P90</span></div></div>
      </div>
      <div className="lt-rows">
        {rows.map((s) => (
          <button key={s.id} className="lt-row" onClick={() => go({ page: 'proveedores', supplier: s.id })} title={`${s.id}: P50 ${num(s.leadP50)} días, P90 ${num(s.leadP90)} días, ${pct(s.onTime)} a tiempo`}>
            <span className="lt-id">{s.id}</span>
            <span className="lt-track">
              {ticks.map((t) => <i key={t} className="lt-tick" style={{ left: `${(t / max) * 100}%` }} />)}
              <span className="lt-bar" style={{ left: `${(s.leadP50 / max) * 100}%`, width: `${(((s.leadP90 ?? s.leadP50) - s.leadP50) / max) * 100}%` }} />
              <span className="lt-dot" style={{ left: `${(s.leadP50 / max) * 100}%` }} />
            </span>
            <span className="lt-n num">{num(s.leadP50)}<small>–{num(s.leadP90)} d</small></span>
            <span className={`lt-ot num${s.onTime < 0.2 ? ' bad' : ''}`}>{pct(s.onTime)}</span>
          </button>
        ))}
        <div className="lt-row axis"><span /><span className="lt-track">{ticks.map((t) => <small key={t} style={{ left: `${(t / max) * 100}%` }}>{t}</small>)}</span><span className="lt-n">días</span><span className="lt-ot">a tiempo</span></div>
      </div>
    </section>
  );
}

function ModelCard({ val, onMore }) {
  const [unit, setUnit] = useState('wape');
  if (!val) return <section className="card"><Loading /></section>;
  const rows = val.rows.filter((r) => r[unit] != null).sort((a, b) => a[unit] - b[unit]);
  const bench = rows.filter((r) => r.is_benchmark).sort((a, b) => a[unit] - b[unit])[0];
  const p2 = rows.find((r) => r.model === 'p2_selected');
  const lgb = rows.find((r) => r.model === 'lightgbm');
  const max = Math.max(...rows.map((r) => r[unit]));
  const rel = (r) => (bench ? r[unit] / bench[unit] - 1 : null);
  const say = (r) => { const d = rel(r); return d == null ? '' : d < 0 ? `${num(-d * 100, 0)} % menos error` : `${num(d * 100, 0)} % más error`; };
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Eficiencia del modelo
            <Info title="Eficiencia del modelo">Error del pronóstico mensual en el período de prueba, con origen móvil (cada mes el modelo solo ve datos hasta el mes anterior). <b>WAPE valorizado</b>: <Formula>Σ costo·|pronóstico − real| / Σ costo·real</Formula>; pesa más los materiales caros. <b>En unidades</b>: la misma cuenta sin costo, comparable con los benchmarks de referencia. Menor es mejor. En gris, métodos de referencia.</Info>
          </h3>
          <p>{p2 && bench ? <>P2 frente al mejor método de referencia ({MODEL_NAMES[bench.model]}): <b className={rel(p2) < 0 ? 'good' : 'bad'}>{say(p2)}</b>{lgb && <>; LightGBM solo: <b className={rel(lgb) < 0 ? 'good' : 'bad'}>{say(lgb)}</b></>}</> : 'WAPE en el período de prueba'}</p>
        </div>
        <div className="end">
          <div className="seg">
            <button className={unit === 'wape' ? 'on' : ''} onClick={() => setUnit('wape')}>Valorizado</button>
            <button className={unit === 'wape_units' ? 'on' : ''} onClick={() => setUnit('wape_units')}>Unidades</button>
          </div>
        </div>
      </div>
      <div className="wape-rows">
        {rows.map((r) => (
          <div key={r.model} className={`wape-row${r.is_benchmark ? ' bench' : ''}${r.model === 'p2_selected' ? ' main' : ''}`}>
            <span>{MODEL_NAMES[r.model] ?? r.model}</span>
            <span className="wape-track"><i style={{ width: `${(r[unit] / max) * 100}%` }} /></span>
            <b className="num">{pct(r[unit], 1)}</b>
          </div>
        ))}
      </div>
      <div className="card-foot"><span className="t-label">{rows[0]?.n_materials} materiales A/B/C con historia</span><button className="link" onClick={onMore}>Ver validación completa <ArrowUpRight size={13} /></button></div>
    </section>
  );
}

function Resumen({ all, ab, val, go, fichaGo, setTab }) {
  const cur = DASHBOARD.current;
  const rel = DASHBOARD.released;
  const svc = DASHBOARD.service;
  const toOrder = SPARES.filter((s) => s.action === 'order');
  const orderValue = sum(toOrder.map((s) => s.value));
  const capSpark = all ? scOf(all, 'P0_obs').monthly.map((m, i) => ({ obs: m.capital, p2: scOf(all, 'P2').monthly[i].capital })) : [];
  const fr0 = valOf(ab, 'P0_sim', 'fill_rate_ab') ?? svc.P0_sim?.fill_rate_ab?.value;
  const fr2 = valOf(ab, 'P2', 'fill_rate_ab') ?? svc.P2?.fill_rate_ab?.value;
  const so0 = valOf(ab, 'P0_sim', 'stockouts_ab') ?? svc.P0_sim?.stockouts_ab?.value;
  const so2 = valOf(ab, 'P2', 'stockouts_ab') ?? svc.P2?.stockouts_ab?.value;
  return (
    <div className="rep-scroll">
      <div className="kpis">
        <Kpi label="Capital en bodega" value={cop(cur.capital_end.value)} delta={`nov 2026; ${cop(cur.capital_in_transit_end.value)} en tránsito`} tone="neutral"
          info={<>Valor del stock físico al cierre de noviembre de 2026 (<Formula>Σ stock final × costo</Formula>, hoja Historico_mensual). Las OC abiertas se cuentan aparte como capital en tránsito. <FichaLink id="capital">Ficha de capital</FichaLink></>}>
          <Spark data={capSpark} keys={[{ key: 'obs', color: C.P0_sim }, { key: 'p2', color: C.P2 }]} />
        </Kpi>
        <Kpi label="Capital liberado con P2" value={cop(rel.P2.avg.value)} delta={`promedio; ${cop(rel.P2.end.value)} al cierre`}
          info={<><Formula>Capital P0 simulada − Capital P2</Formula>, promedio de los 12 meses de prueba. Simulación: P2 parte del mismo stock y solo compra distinto, sin liquidar nada. P1 libera {cop(rel.P1.avg.value)} en promedio. <FichaLink id="p0sim">Por qué contra P0 simulada</FichaLink></>}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="#efeff3" strokeWidth="5" /><circle cx="20" cy="20" r="16" fill="none" stroke={C.P2} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${Math.max(0, rel.P2.avg.value / cur.capital_avg.value) * 100.5} 100.5`} transform="rotate(-90 20 20)" /></svg>
        </Kpi>
        <Kpi label="Servicio crítico A/B" value={pct(fr2, 1)} delta={fr0 != null && fr2 != null ? `${fmtDelta('pct', fr2 - fr0)} frente a la política actual` : ''} tone={fr2 >= fr0 ? undefined : 'bad'}
          info={<>Fill rate valorizado de los materiales A (disponibilidad operativa) y B (seguridad de procesos): <Formula>Σ servido × costo / Σ demanda × costo</Formula>. P2 frente a P0 simulada, 12 meses de prueba. <FichaLink id="clases">Clases y servicio crítico</FichaLink></>}>
          <div className="mini-bars"><i style={{ width: `${(fr2 ?? 0) * 100}%`, background: C.P2 }} /><i style={{ width: `${(fr0 ?? 0) * 100}%`, background: C.P0_sim }} /></div>
        </Kpi>
        <Kpi label="Rupturas A/B" value={`${num(so0)} → ${num(so2)}`} delta="material-mes con faltante, política actual → P2"
          info={<>Número de material-mes de clase A o B con faltante mayor que cero en los 12 meses de prueba. Izquierda: política actual simulada; derecha: P2. <FichaLink id="servicio">Cómo se mide</FichaLink></>} />
        <Kpi label="Pedir ya" value={`${toOrder.length} materiales`} delta={`${cop(orderValue)} sugeridos al ${fmtDate(AS_OF)}`} onClick={() => go({ page: 'inventario', filter: 'pedir' })}
          info="Recomendación P2 al 1 de diciembre de 2026: la posición (stock + OC abiertas) está en o bajo el punto de pedido s, así que conviene pedir hasta S. Pulsa para verlos en el inventario." />
      </div>
      <div className="dash-row r1">
        <ShortageCard ab={ab} fichaGo={fichaGo} />
        <InventoryCard all={all} ab={ab} fichaGo={fichaGo} />
      </div>
      <div className="dash-row r2">
        <SupplierCard go={go} />
        <ModelCard val={val} onMore={() => setTab('modelo')} />
      </div>
    </div>
  );
}

/* ======================= Comparación ======================= */
const ROWS = [
  { group: 'Capital' },
  { key: 'capital_avg', label: 'Capital en bodega, promedio', kind: 'cop', better: 'low', f: 'Σ stock final × costo, media de 12 meses', info: 'Valor medio del stock físico durante los 12 meses de prueba.', ficha: 'capital' },
  { key: 'capital_end', label: 'Bodega de cierre', kind: 'cop', better: 'low', f: 'Σ stock final × costo en nov 2026', info: 'Valor del stock físico al terminar el período de prueba.', ficha: 'capital' },
  { key: 'capital_in_transit_avg', label: 'En tránsito, promedio', kind: 'cop', better: null, f: 'Σ unidades en OC abiertas × costo', info: 'Valor de lo pedido que aún no llega. No es mejor ni peor por sí solo: depende de los plazos.', ficha: 'capital' },
  { key: 'excess_value', label: 'Excedente de cierre', kind: 'cop', better: 'low', f: 'ABC: máx(0, stock − S de P1) × costo; D/E: stock sin plan', info: 'Stock por encima de lo necesario al cierre. Potencial de reubicar o liquidar, no realizado.', ficha: 'excedente' },
  { key: 'no_movement_value', label: 'Sin movimiento', kind: 'cop', better: 'low', f: 'stock × costo sin consumo en 6 meses', info: 'Materiales A/B/C con stock que no se consumieron en los últimos 6 meses.' },
  { key: 'coverage_months', label: 'Cobertura', kind: 'months', better: null, f: 'capital al cierre / demanda valorizada media mensual', info: 'Cuántos meses de demanda cubre el stock de cierre.' },
  { group: 'Servicio' },
  { key: 'fill_rate_value', label: 'Servicio valorizado', kind: 'pct', better: 'high', f: 'Σ servido × costo / Σ demanda × costo', info: 'Qué parte del valor demandado se entregó.', ficha: 'servicio' },
  { key: 'fill_rate_ab', label: 'Servicio crítico A/B', kind: 'pct', better: 'high', f: 'mismo cálculo, solo clases A y B', info: 'A: disponibilidad operativa. B: seguridad de procesos. Según la Guía del reto no se degradan automáticamente.', ficha: 'clases' },
  { key: 'fill_rate_lines', label: 'Líneas atendidas completas', kind: 'pct', better: 'high', f: 'material-mes atendidos completos / con demanda', info: 'Porcentaje de pedidos mensuales por material que se atendieron sin faltante.' },
  { key: 'stockouts_ab', label: 'Rupturas A/B', kind: 'count', better: 'low', f: 'material-mes A/B con faltante > 0', info: 'Veces que un repuesto crítico no alcanzó en un mes.', ficha: 'clases' },
  { group: 'Compras (proxy)' },
  { key: 'urgent_orders_proxy', label: 'Compras urgentes', kind: 'count', better: 'low', f: 'OC emitidas en un mes con faltante del mismo material', info: 'Aproximación: el Excel no marca las compras urgentes.', ficha: 'proxies' },
  { key: 'unnecessary_orders_proxy', label: 'Órdenes innecesarias', kind: 'count', better: 'low', f: 'recepciones que dejan el stock sobre el máximo de la política', info: 'Aproximación, solo clases A/B/C.', ficha: 'proxies' },
];

function domainFor(kind, nums) {
  const hi = Math.max(...nums);
  const lo = Math.min(...nums);
  if (kind === 'pct') {
    const a = Math.max(0, Math.floor((lo - 0.01) * 20) / 20);
    return [a, Math.min(1, Math.max(a + 0.05, Math.ceil((hi + 0.005) * 20) / 20))];
  }
  return [0, hi > 0 ? hi * 1.06 : 1];
}

function Dumbbell({ row, cmp, open, onToggle }) {
  const vals = SC.map((s) => ({ ...s, k: kpiOf(cmp, s.id, row.key) })).map((s) => ({ ...s, v: s.k?.value ?? null }));
  const nums = vals.filter((x) => x.v != null).map((x) => x.v);
  if (!nums.length) return null;
  const [lo, hi] = domainFor(row.kind, nums);
  const x = (v) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  const v0 = vals[1].v;
  const v2 = vals[3].v;
  const d1 = vals[2].v != null && v0 != null ? vals[2].v - v0 : null;
  const d2 = v2 != null && v0 != null ? v2 - v0 : null;
  const g2 = goodness(row.better, d2);
  const note = vals.find((s) => s.k?.note)?.k?.note;
  return (
    <>
      <div className={`db-row${open ? ' open' : ''}`} onClick={onToggle} role="button" aria-expanded={open}>
        <div className="db-l">
          <b>{row.label} <Info title={row.label}>{row.info} {row.ficha && <FichaLink id={row.ficha}>Abrir ficha</FichaLink>}</Info></b>
          <Formula>{row.f}</Formula>
        </div>
        <div className="db-strip">
          <span className="db-axis"><small>{fmtKind(row.kind, lo)}</small><small>{fmtKind(row.kind, hi)}</small></span>
          {v0 != null && v2 != null && <span className={`db-seg ${g2}`} style={{ left: x(Math.min(v0, v2)), width: `calc(${x(Math.max(v0, v2))} - ${x(Math.min(v0, v2))})` }} />}
          {vals.filter((s) => s.v != null).map((s) => (
            <span key={s.id} className={`db-dot ${s.id}`} style={{ left: x(s.v), background: s.id === 'P0_obs' ? 'transparent' : C[s.id], borderColor: C[s.id] }} title={`${s.name}: ${fmtKind(row.kind, s.v)}`} />
          ))}
        </div>
        <div className="db-v num">{fmtKind(row.kind, v0)} <span>→</span> <b>{fmtKind(row.kind, v2)}</b></div>
        <div className="db-d num">
          <span className={goodness(row.better, d1)}>{fmtDelta(row.kind, d1)}</span>
          <span className={g2}><b>{fmtDelta(row.kind, d2)}</b></span>
        </div>
      </div>
      {open && (
        <div className="db-detail">
          {vals.map((s) => (
            <div key={s.id}><i className={s.id === 'P0_obs' ? 'ring' : ''} style={{ background: s.id === 'P0_obs' ? 'transparent' : C[s.id], borderColor: C[s.id] }} /><span>{s.name}</span><b className="num">{s.v == null ? (s.k?.status === 'not_available' ? 'No aplica' : '—') : fmtKind(row.kind, s.v)}</b>{s.k?.label && <LabelChip label={s.k.label} />}</div>
          ))}
          {note && <p className="t-label">{note}</p>}
        </div>
      )}
    </>
  );
}

const MONTHLY_METRICS = [
  { key: 'capital', label: 'Capital en bodega', kind: 'cop' },
  { key: 'capital_in_transit', label: 'En tránsito', kind: 'cop' },
  { key: 'shortage_value', label: 'Valor no atendido', kind: 'cop' },
  { key: 'fill_rate_value', label: 'Servicio valorizado', kind: 'pct' },
  { key: 'stockouts_ab', label: 'Rupturas A/B', kind: 'count' },
  { key: 'orders_count', label: 'OC emitidas', kind: 'count' },
];

function MonthlyCard({ cmp }) {
  const [metric, setMetric] = useState('capital');
  const [hidden, setHidden] = useState(new Set());
  const m = MONTHLY_METRICS.find((x) => x.key === metric);
  const data = scOf(cmp, 'P0_sim').monthly.map((row, i) => Object.fromEntries([['month', row.month], ...SC.map((s) => [s.id, scOf(cmp, s.id)?.monthly[i]?.[metric] ?? null])]));
  const toggle = (id) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Mes a mes <Info title="Mes a mes">Trayectoria de cada escenario en los 12 meses de prueba. P0 observada (línea oscura) son los datos reales; las demás son simulación con la misma demanda. Pulsa la leyenda para ocultar una serie.</Info></h3>
          <p>{m.label}</p>
        </div>
        <div className="end">
          <select className="select-mini" value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Indicador">
            {MONTHLY_METRICS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </div>
      </div>
      <ScenarioLegend hidden={hidden} onToggle={toggle} />
      <div className="chart" style={{ minHeight: 210 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#f0f0f3" vertical={false} />
            <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={mon} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => (m.kind === 'pct' ? pct(v) : m.kind === 'cop' ? axisCop(v) : num(v))} domain={m.kind === 'pct' ? ['auto', 1] : [0, 'auto']} allowDecimals={false} />
            <Tooltip content={<Tip kind={m.kind} />} cursor={{ stroke: '#d1d1d6' }} />
            {!hidden.has('P0_obs') && <Line dataKey="P0_obs" stroke={C.P0_obs} strokeWidth={1.6} dot={false} isAnimationActive={false} />}
            {!hidden.has('P0_sim') && <Line dataKey="P0_sim" stroke={C.P0_sim} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
            {!hidden.has('P1') && <Line dataKey="P1" stroke={C.P1} strokeWidth={2} dot={false} isAnimationActive={false} />}
            {!hidden.has('P2') && <Line dataKey="P2" stroke={C.P2} strokeWidth={2.6} dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function FrontierCard({ group }) {
  const { data, error } = useApi('/api/policies/frontier', { class_group: group });
  if (!data) return <section className="card"><Loading error={error} /></section>;
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return (
      <div className="tt">
        <div className="h"><span>{p.scenario ? SC.find((s) => s.id === p.scenario)?.name : `Nivel objetivo ${pct(p.service_level_target, 1)}`}</span>{p.is_selected && <span>elegido</span>}</div>
        <div className="r">Capital promedio<b>{cop(p.capital_avg)}</b></div>
        <div className="r">Servicio<b>{pct(p.fill_rate, 1)}</b></div>
      </div>
    );
  };
  const dot = (color) => (props) => {
    const { cx, cy, payload } = props;
    if (cx == null) return null;
    return payload.is_selected
      ? <g key={`${cx}-${cy}`}><circle cx={cx} cy={cy} r={7} fill="#fff" stroke={color} strokeWidth={2.5} /><circle cx={cx} cy={cy} r={3} fill={color} /></g>
      : <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={3.2} fill={color} stroke="#fff" strokeWidth={1.5} />;
  };
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Frontera capital frente a servicio
            <Info title="Frontera capital frente a servicio">Cada curva barre el nivel de servicio objetivo (80 % a 99,5 %) y muestra el capital promedio que exige y el servicio que logra en la prueba. El círculo grande es el nivel elegido en la validación interna, antes de mirar la prueba. P0 es un punto. A igual servicio, la curva más a la izquierda usa menos capital.</Info>
          </h3>
          <p>{group === 'AB' ? 'Materiales A/B' : group === 'ABC' ? 'Materiales A/B/C' : 'Todas las clases'}; capital promedio y fill rate valorizado</p>
        </div>
        <div className="end"><ScenarioLegend compact /></div>
      </div>
      <div className="chart" style={{ minHeight: 220 }}>
        <ResponsiveContainer>
          <ComposedChart margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="#f0f0f3" />
            <XAxis type="number" dataKey="capital_avg" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={axisCop} domain={['auto', 'auto']} />
            <YAxis type="number" dataKey="fill_rate" tick={AXIS} axisLine={false} tickLine={false} width={48} tickFormatter={(v) => pct(v)} domain={['auto', 'auto']} />
            <Tooltip content={tip} cursor={false} />
            {data.curves.map((c) => <Line key={c.scenario} data={c.points} dataKey="fill_rate" stroke={C[c.scenario]} strokeWidth={2} dot={dot(C[c.scenario])} activeDot={false} isAnimationActive={false} />)}
            <Scatter data={data.p0_points.filter((p) => p.scenario === 'P0_sim')} dataKey="fill_rate" fill={C.P0_sim} isAnimationActive={false} />
            <Scatter data={data.p0_points.filter((p) => p.scenario === 'P0_obs')} dataKey="fill_rate" fill="#fff" stroke={C.P0_obs} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Comparacion({ all, ab, group, setGroup }) {
  const abc = useApi(group === 'ABC' ? '/api/policies/compare' : null, { class_group: 'ABC' });
  const cmp = group === 'AB' ? ab : group === 'ABC' ? abc.data : all;
  const [open, setOpen] = useState(null);
  if (!cmp) return <div className="rep-scroll"><Loading /></div>;
  const eng = cmp.engine_check;
  return (
    <div className="rep-scroll">
      <div className="cmp-head">
        <div className="seg">
          {[['ALL', 'Todas las clases'], ['AB', 'Críticos A/B'], ['ABC', 'A/B/C']].map(([id, l]) => <button key={id} className={group === id ? 'on' : ''} onClick={() => setGroup(id)}>{l}</button>)}
        </div>
        {eng && (
          <span className={`engine ${eng.passed ? 'ok' : 'ko'}`}>
            {eng.passed && <Check size={13} />} Motor validado: P0 simulada reproduce la real con {num(eng.capital_avg_error_pct, 1)} % de error en capital y {num(eng.fill_rate_value_error_pp, 1)} pp en servicio
            <Info title="Validación del motor">Antes de comparar, el motor corre la política actual y se compara con lo que pasó de verdad (P0 observada). Tolerancia: {num(eng.tolerance_pct)} %. <FichaLink id="p0sim">Por qué importa</FichaLink></Info>
          </span>
        )}
      </div>
      <section className="card db-card">
        <div className="card-head">
          <div>
            <h3>Resultado del modelo por indicador</h3>
            <p>Cada fila ubica los cuatro escenarios en la misma escala. Pulsa una fila para ver las cifras exactas.</p>
          </div>
          <div className="end"><ScenarioLegend /></div>
        </div>
        <div className="db-grid">
          <div className="db-h"><span>Indicador y fórmula</span><span>Escala</span><span>P0 sim. → P2</span>
            <span>Cambio vs. P0 sim. <Info title="Cambio frente a P0 simulada">Valor de P1 (arriba) y P2 (abajo) menos el de la política actual corrida en el mismo motor. Verde: mejora. Ámbar: empeora. Gris: neutro o sin cambio. En capital, un cambio negativo es capital liberado. <FichaLink id="p0sim">Ficha</FichaLink></Info><small>arriba P1, abajo P2</small></span>
          </div>
          {ROWS.map((r, i) => (r.group
            ? <div key={r.group} className="db-group">{r.group}</div>
            : <Dumbbell key={r.key} row={r} cmp={cmp} open={open === r.key} onToggle={() => setOpen(open === r.key ? null : r.key)} />
          ))}
        </div>
      </section>
      <div className="dash-row r1">
        <MonthlyCard cmp={cmp} />
        <FrontierCard group={group} />
      </div>
    </div>
  );
}

/* ======================= Oportunidades y compras ======================= */
const OPP_FILTER = { excess: 'exceso', no_movement: 'sinmov', unnecessary_open_order: 'oc', stockout_risk_ab: 'ruptura' };
const OPP_RULE = {
  excess: 'Stock sobre S de P1 (A/B/C) o sobre los planes abiertos (D/E)',
  no_movement: 'Stock y ningún consumo en 6 meses',
  unnecessary_open_order: 'OC abierta que deja la posición sobre S',
  stockout_risk_ab: 'Probabilidad > 5 % de faltante en el lead time',
};

function Oportunidades({ go }) {
  const top = [...OPPORTUNITIES].filter((o) => o.impact_cop?.value != null).sort((a, b) => b.impact_cop.value - a.impact_cop.value).slice(0, 8);
  const byAction = ['order', 'review_open_order', 'reduce', 'none'].map((a) => {
    const xs = SPARES.filter((s) => s.action === a);
    return { a, n: xs.length, v: sum(xs.map((s) => (a === 'none' ? 0 : s.value))), appr: xs.filter((s) => s.approval).length };
  });
  const noData = SPARES.filter((s) => !s.action).length;
  const ACT_FILTER = { order: 'pedir', review_open_order: 'oc', reduce: 'exceso' };
  return (
    <div className="rep-scroll">
      <section className="card">
        <div className="card-head">
          <div>
            <h3>Oportunidades al cierre de noviembre de 2026 <Info title="Oportunidades">Calculadas sobre el estado real al cierre. Los importes por tipo no se suman: un material puede estar en varios. <FichaLink id="oportunidades">Ficha</FichaLink></Info></h3>
            <p>Pulsa un tipo para ver sus materiales en el inventario</p>
          </div>
          <div className="end"><LabelChip label="CALCULADO" /></div>
        </div>
        <div className="opp-types">
          {OPP_TOTALS.map((t) => (
            <button key={t.type} className={`opp-type ${t.type}`} onClick={() => go({ page: 'inventario', filter: OPP_FILTER[t.type] })}>
              <small>{OPP_TXT[t.type] ?? t.type}</small>
              <b className="num">{cop(t.impact_cop.value)}</b>
              <span>{t.count} materiales</span>
              <em>{OPP_RULE[t.type]}</em>
            </button>
          ))}
        </div>
      </section>
      <div className="dash-row r1">
        <section className="card">
          <div className="card-head">
            <div><h3>Las de mayor impacto</h3><p>Acción recomendada por material</p></div>
          </div>
          <div className="opp-top">
            {top.map((o) => (
              <button key={o.id} className="opp-row" onClick={() => go({ page: 'inventario', spare: o.material_id })} title={o.impact_cop.note ?? ''}>
                <span className={`cls cls-${o.class}`}>{o.class}</span>
                <span className="o-main"><b>{o.material_description} <small>{o.material_id}</small></b><small>{o.recommended_action}</small></span>
                <span className="o-tag">{OPP_TXT[o.type]}{o.requires_technical_approval && <i>Aprobación técnica</i>}</span>
                <b className="num">{cop(o.impact_cop.value)}</b>
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Propuesta P2 al {fmtDate(AS_OF)} <Info title="Propuesta P2">Para cada material, con los datos hasta nov 2026: si la posición (stock + OC abiertas) está en o bajo s, pedir hasta S; si hay OC abierta que la deja sobre S, revisarla; si el stock supera S, no reponer y evaluar reubicar. Los cambios en materiales A/B requieren aprobación técnica.</Info></h3>
              <p>{SPARES.length} materiales; {noData} nuevos sin historia suficiente</p>
            </div>
            <div className="end"><LabelChip label="PREDICCIÓN" /></div>
          </div>
          <div className="prop-rows">
            {byAction.map((r) => (
              <button key={r.a} className={`prop-row ${r.a}`} onClick={ACT_FILTER[r.a] ? () => go({ page: 'inventario', filter: ACT_FILTER[r.a] }) : undefined} disabled={!ACT_FILTER[r.a]}>
                <span className="n num">{r.n}</span>
                <span className="l">{ACTION_TXT[r.a]}{r.appr > 0 && <small>{r.appr} con aprobación técnica</small>}</span>
                {r.a !== 'none' && <b className="num">{cop(r.v)}</b>}
              </button>
            ))}
          </div>
          <div className="card-foot">
            <a className="btn" href={url('/api/recommendations/export', { scenario: 'P2' })} download><Download size={14} /> CSV de la propuesta</a>
            <FichaLink id="importes">Por qué no coinciden los importes</FichaLink>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ======================= Modelo y validación ======================= */
function Modelo({ val }) {
  const [groupBy, setGroupBy] = useState('global');
  const grouped = useApi('/api/validation/forecast', groupBy === 'global' ? null : { group_by: groupBy });
  const v = groupBy === 'global' ? val : grouped.data;
  const fi = useApi('/api/validation/feature-importance');
  const eng = useApi('/api/validation/engine');
  const sens = useApi('/api/policies/sensitivity');
  const groups = v ? [...new Set(v.rows.map((r) => r.group))] : [];
  const PARAM = { lead_time: 'Lead time', demand: 'Demanda', unit_cost: 'Costo unitario', service_level: 'Nivel de servicio' };
  return (
    <div className="rep-scroll">
      <section className="card">
        <div className="card-head">
          <div>
            <h3>Error del pronóstico por modelo <Info title="Error del pronóstico">Período de prueba ({fmtMonth(TEST_PERIOD.start)} a {fmtMonth(TEST_PERIOD.end)}), origen móvil. WAPE valorizado: <Formula>Σ costo·|ŷ − y| / Σ costo·y</Formula>. Sesgo: <Formula>Σ costo·(ŷ − y) / Σ costo·y</Formula> (positivo = sobrepronostica). Pinball q90 mide la calidad del cuantil 90 que fija el punto de pedido. Menor es mejor.</Info></h3>
            <p>En gris, métodos de referencia. Si el modelo no los supera, se muestra así.</p>
          </div>
          <div className="end">
            <div className="seg">
              {[['global', 'Global'], ['class', 'Por clase'], ['pattern', 'Por patrón']].map(([id, l]) => <button key={id} className={groupBy === id ? 'on' : ''} onClick={() => setGroupBy(id)}>{l}</button>)}
            </div>
          </div>
        </div>
        {!v ? <Loading error={grouped.error} /> : (
          <div className="val-groups">
            {groups.map((g) => {
              const rows = v.rows.filter((r) => r.group === g).sort((a, b) => (a.wape ?? 9) - (b.wape ?? 9));
              return (
                <table key={g} className="grid val-t">
                  <thead><tr><th>{groupBy === 'global' ? 'A/B/C' : g} <small>{rows[0]?.n_materials} mat.</small></th><th className="r">WAPE</th><th className="r">Unidades</th><th className="r">Sesgo</th><th className="r">Pinball q90</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.model} className={`${r.is_benchmark ? 'bench' : ''}${r.model === 'p2_selected' ? ' main' : ''}`}>
                        <td>{MODEL_NAMES[r.model] ?? r.model}</td>
                        <td className="r">{pct(r.wape, 1)}</td><td className="r">{pct(r.wape_units, 1)}</td>
                        <td className="r">{r.bias == null ? '—' : `${r.bias > 0 ? '+' : ''}${num(r.bias * 100, 1)} %`}</td>
                        <td className="r">{r.pinball_q90 == null ? '—' : num(r.pinball_q90, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })}
          </div>
        )}
        {val && (
          <Note title="Benchmarks de referencia del reto y su reproducción">
            <p>{val.reference_benchmarks[0]?.definition}.</p>
            <div className="bench-rows">
              {val.reference_benchmarks.map((b) => (
                <div key={b.model}><span>{MODEL_NAMES[b.model] ?? b.model}</span><b className="num">{pct(b.wape, 1)}</b><small>reproducido {pct(b.reproduced_wape, 1)}</small></div>
              ))}
            </div>
          </Note>
        )}
      </section>

      <div className="dash-row half">
        <section className="card">
          <div className="card-head"><div><h3>Qué mira el modelo predictivo <Info title="Importancia de variables">Importancia relativa de cada variable en el modelo LightGBM de P2 (ganancia acumulada en los árboles, normalizada a 100 %). Todas existen en el Excel: no hay sensores ni historial de fallas.</Info></h3><p>LightGBM, 10 variables principales</p></div></div>
          {!fi.data ? <Loading error={fi.error} /> : (
            <div className="wape-rows fi">
              {fi.data.features.slice(0, 10).map((f) => (
                <div key={f.feature} className="wape-row"><span title={f.feature}>{f.description}</span><span className="wape-track"><i style={{ width: `${(f.importance / fi.data.features[0].importance) * 100}%` }} /></span><b className="num">{pct(f.importance, 1)}</b></div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <div className="card-head"><div><h3>Sensibilidad de P2 <Info title="Sensibilidad">Cuánto cambian el capital liberado y el servicio A/B si el lead time, la demanda o el costo varían ±20 %, o si el nivel de servicio objetivo sube o baja un escalón. La barra va del valor con el parámetro bajo al valor con el parámetro alto.</Info></h3><p>Capital liberado promedio y servicio A/B</p></div><div className="end"><LabelChip label="SIMULACIÓN" /></div></div>
          {!sens.data ? <Loading error={sens.error} /> : ['capital_released_avg', 'fill_rate_ab'].map((k) => {
            const items = sens.data.items.filter((i) => i.kpi === k);
            const all = items.flatMap((i) => [i.at_low, i.at_high, i.base]).filter((x) => x != null);
            const lo = Math.min(...all), hi = Math.max(...all);
            const x = (val2) => ((val2 - lo) / (hi - lo || 1)) * 100;
            const kind = k === 'fill_rate_ab' ? 'pct' : 'cop';
            const base = items[0]?.base;
            return (
              <div key={k} className="tornado">
                <div className="tn-h">{k === 'fill_rate_ab' ? 'Servicio crítico A/B' : 'Capital liberado'} <small>base {fmtKind(kind, base)}</small></div>
                {items.map((i) => (
                  <div key={i.parameter} className="tn-row" title={`${PARAM[i.parameter]} ${num(i.low_change_pct, 0)} %: ${fmtKind(kind, i.at_low)} · +${num(i.high_change_pct, 0)} %: ${fmtKind(kind, i.at_high)}`}>
                    <span>{PARAM[i.parameter]}</span>
                    <span className="tn-track">
                      <i className="tn-base" style={{ left: `${x(base)}%` }} />
                      <b style={{ left: `${Math.min(x(i.at_low), x(i.at_high))}%`, width: `${Math.max(1.2, Math.abs(x(i.at_high) - x(i.at_low)))}%` }} />
                    </span>
                    <small className="num">{fmtKind(kind, i.at_low)} / {fmtKind(kind, i.at_high)}</small>
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      </div>

      <section className="card notes-card">
        <div className="card-head"><div><h3>Notas del modelo</h3><p>Detalle técnico para quien quiera revisarlo</p></div></div>
        <Note title="Validación temporal">
          <p>Entrenamiento dic 2021 a nov 2025 (48 meses). Validación interna dic 2024 a nov 2025, dentro del entrenamiento, para elegir modelos y niveles de servicio. Prueba dic 2025 a nov 2026 (12 meses observados).</p>
          <p>En la prueba el pronóstico usa origen móvil: en el mes t el modelo solo ve la demanda hasta t−1. Hiperparámetros, niveles de servicio y reglas quedan congelados antes de mirar la prueba.</p>
          <p>Prohibido por fuga de información: usar la hoja Parametros en el backtest (se calculó con consumo hasta nov 2026), usar planes antes de su fecha de planificación y calcular lead times con OC recibidas después del corte.</p>
        </Note>
        <Note title="Selección de modelo y nivel de servicio">
          <p>P1 elige por patrón de demanda (suave, errática, intermitente, irregular) el método de menor WAPE valorizado con pronóstico a un mes en los 12 meses previos al corte. P2 añade LightGBM como candidato; gana en los patrones intermitente y por defecto.</p>
          <p>Nivel de servicio A/B: el de menor capital cuyo servicio A/B en la validación interna no sea peor que el de P0 simulada. Clase C fija en 95 %.</p>
        </Note>
        <Note title="Corrección de sesgo y cuantiles">
          <p>Los pronósticos de LightGBM se multiplican por <Formula>Σ costo·demanda / Σ costo·pronóstico</Formula> medido en los 12 meses previos al corte, sin datos de prueba.</p>
          <p>El punto de pedido sale de un LightGBM cuantílico sobre la demanda acumulada durante el lead time: <Formula>s = cuantil al nivel de servicio − 1</Formula>; <Formula>S = s + 3 meses de demanda pronosticada</Formula>. Donde no hay cuantil, se usa el bootstrap de P1.</p>
        </Note>
        <Note title="Validación del motor de simulación">
          {!eng.data ? <Loading error={eng.error} /> : (
            <div className="bench-rows">
              {eng.data.kpis.map((k) => (
                <div key={k.kpi}><span>{{ capital_avg: 'Capital promedio', fill_rate_value: 'Servicio valorizado', stockouts_ab: 'Rupturas A/B' }[k.kpi] ?? k.kpi}</span><b className="num">{k.kpi === 'capital_avg' ? cop(k.observed) : k.kpi === 'fill_rate_value' ? pct(k.observed, 1) : num(k.observed)}</b><small>simulado {k.kpi === 'capital_avg' ? cop(k.simulated) : k.kpi === 'fill_rate_value' ? pct(k.simulated, 1) : num(k.simulated)}; error {num(k.error_pct, 1)} % {k.passed ? '✓' : '✗'}</small></div>
              ))}
            </div>
          )}
        </Note>
        <Note title="Supuestos y limitaciones">
          <p>Costo unitario de catálogo constante en todo el período. Faltantes como venta perdida (no se arrastran). Lead time de compras nuevas: P50 real del material en entrenamiento, o el plazo nominal si hay menos de 3 OC recibidas.</p>
          <p>P2 no usa probabilidad de falla, MTBF ni degradación: esos datos no existen en el Excel.</p>
          <PendingData ids={['survival', 'probsp', 'health_score', 'lost_profit']} title="Pendiente de datos" />
        </Note>
        <p className="t-label" style={{ marginTop: 10 }}>Corrida {RUN}</p>
      </section>
    </div>
  );
}

/* ======================= Página ======================= */
const TABS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'comparacion', label: 'Comparación' },
  { id: 'oportunidades', label: 'Oportunidades y compras' },
  { id: 'modelo', label: 'Modelo y validación' },
];
const FICHAS_BY_TAB = {
  comparacion: ['escenarios', 'p0sim', 'clases', 'servicio', 'capital', 'excedente', 'ab', 'proxies', 'limites'],
  oportunidades: ['oportunidades', 'importes', 'excedente', 'clases', 'limites'],
  modelo: ['escenarios', 'p0sim', 'servicio', 'limites'],
};

export default function Dashboards({ go }) {
  const [tab, setTab] = useState('resumen');
  const [group, setGroup] = useState('ALL');
  const [open, setOpenRaw] = useState(null);
  const all = useApi('/api/policies/compare', { class_group: 'ALL' });
  const ab = useApi('/api/policies/compare', { class_group: 'AB' });
  const val = useApi('/api/validation/forecast');
  const fichas = useMemo(() => buildFichas({ all: all.data, ab: ab.data }), [all.data, ab.data]);
  // Desde Resumen (sin columna de fichas) abrir una ficha lleva a la pestaña que la contiene
  const setOpen = (id) => {
    if (id && !(FICHAS_BY_TAB[tab] ?? []).includes(id)) setTab(Object.keys(FICHAS_BY_TAB).find((t) => FICHAS_BY_TAB[t].includes(id)) ?? 'comparacion');
    if (id === 'ab') setGroup('AB');
    setOpenRaw(id);
  };
  const ctx = { open, setOpen };
  const err = all.error || ab.error;

  return (
    <FichaCtx.Provider value={ctx}>
      <div className="dash rep">
        <div className="page-title">
          <h1 className="t-display">Resultados</h1>
          <span className="t-sub" style={{ paddingBottom: 3 }}>Prueba {fmtMonth(TEST_PERIOD.start)} a {fmtMonth(TEST_PERIOD.end)} con la demanda real; recomendaciones al {fmtDate(AS_OF)}</span>
          <div className="seg rep-tabs" role="tablist" aria-label="Sección del informe">
            {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
          </div>
        </div>
        {err && <div className="chart-ph">No se pudo cargar la comparación: {err.message}</div>}
        <div className={`rep-body${FICHAS_BY_TAB[tab] ? ' with-fichas' : ''}`}>
          {tab === 'resumen' && <Resumen all={all.data} ab={ab.data} val={val.data} go={go} fichaGo={setOpen} setTab={setTab} />}
          {tab === 'comparacion' && <Comparacion all={all.data} ab={ab.data} group={group} setGroup={setGroup} />}
          {tab === 'oportunidades' && <Oportunidades go={go} />}
          {tab === 'modelo' && <Modelo val={val.data} />}
          {FICHAS_BY_TAB[tab] && <FichaColumn fichas={fichas} ids={FICHAS_BY_TAB[tab]} />}
        </div>
      </div>
    </FichaCtx.Provider>
  );
}
