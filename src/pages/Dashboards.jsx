import { useMemo, useState } from 'react';
import { ComposedChart, AreaChart, LineChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot, ResponsiveContainer } from 'recharts';
import { DAILY, MONTHLY, SPARES, TODAY } from '../data';
import { forecast as holt, backtest } from '../forecast';
import { money } from '../components/ui';
import Info from '../components/Info';

const C_MODEL = '#2fb05a';
const C_MODEL_DARK = '#1f7a3c';
const C_BASE = '#a1a1a6';
const C_HIST = '#1d1d1f';
const AXIS = { fill: '#a1a1a6', fontSize: 11.5 };
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const pct = (v, d = 1) => `${v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d })}%`;

// Capital inmovilizado en repuestos, todas las plantas (miles de USD), jul a dic 2026.
// En julio se activó la reposición guiada por el pronóstico.
const INVENTORY = [
  { m: 'Jul', actual: 312, ia: 312 },
  { m: 'Ago', actual: 304, ia: 262 },
  { m: 'Sep', actual: 296, ia: 228 },
  { m: 'Oct', actual: 289, ia: 204 },
  { m: 'Nov', actual: 284, ia: 188 },
  { m: 'Dic', actual: 279, ia: 176 },
];

function ProdTip({ active, payload, cumulative }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const o = cumulative ? p.cOpt : p.optimized;
  const n = cumulative ? p.cNorm : p.normal;
  return (
    <div className="tt">
      <div className="h"><span>{p.day} de diciembre</span><span>{p.real ? 'Real' : 'Previsto'}</span></div>
      <div className="r"><i style={{ background: C_MODEL }} />Con modelo<b>{money(o * 1000)}</b></div>
      <div className="r"><i style={{ background: C_BASE }} />Operación normal<b>{money(n * 1000)}</b></div>
      <div className="r" style={{ marginTop: 4, color: C_MODEL_DARK }}>Diferencia<b>+{money((o - n) * 1000)}</b></div>
    </div>
  );
}

function InvTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tt">
      <div className="h"><span>{p.m} 2026</span><span>miles de USD</span></div>
      <div className="r"><i style={{ background: C_BASE }} />Política actual<b>{money(p.actual * 1000)}</b></div>
      <div className="r"><i style={{ background: C_MODEL }} />Con IA predictiva<b>{money(p.ia * 1000)}</b></div>
      <div className="r" style={{ marginTop: 4, color: C_MODEL_DARK }}>Ahorro<b>{money((p.actual - p.ia) * 1000)}</b></div>
    </div>
  );
}

function DemandTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const isFc = p.hist == null;
  return (
    <div className="tt">
      <div className="h"><span>{p.label}</span><span>{isFc ? 'Pronóstico' : 'Histórico'}</span></div>
      {!isFc && <div className="r"><i style={{ background: C_HIST }} />Consumo<b>{p.hist} u</b></div>}
      {isFc && (
        <>
          <div className="r"><i style={{ background: C_MODEL }} />Pronóstico<b>{p.fc.toFixed(1).replace('.', ',')} u</b></div>
          <div className="r"><i style={{ background: 'rgba(47,176,90,.35)' }} />Intervalo 50 %<b>{p.b50[0].toFixed(0)} a {p.b50[1].toFixed(0)}</b></div>
          <div className="r"><i style={{ background: 'rgba(47,176,90,.15)' }} />Intervalo 90 %<b>{p.b90[0].toFixed(0)} a {p.b90[1].toFixed(0)}</b></div>
        </>
      )}
    </div>
  );
}

// Etiqueta destacada junto al último punto (como en la referencia)
function Badge({ viewBox, value, text }) {
  if (!viewBox) return null;
  const w = 150, h = 48;
  const x = viewBox.x - w - 10;
  const y = viewBox.y - h - 14;
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width={w} height={h} rx={12} fill={C_MODEL_DARK} />
      <text x={w / 2} y={22} textAnchor="middle" fill="#fff" fontSize="17" fontWeight="700" fontFamily="inherit">{value}</text>
      <text x={w / 2} y={38} textAnchor="middle" fill="rgba(255,255,255,.85)" fontSize="11.5" fontFamily="inherit">{text}</text>
    </g>
  );
}

function Spark({ data, keys, height = 34 }) {
  return (
    <div style={{ height, width: 120 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
          {keys.map((k) => <Line key={k.key} dataKey={k.key} stroke={k.color} strokeWidth={k.w ?? 1.8} strokeDasharray={k.dash} dot={false} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Kpi({ label, info, value, delta, good = true, children }) {
  return (
    <div className="kpi">
      <div className="kpi-l">{label} {info && <Info title={label}>{info}</Info>}</div>
      <div className="kpi-row">
        <div className="kpi-v num">{value}</div>
        <div className="kpi-viz">{children}</div>
      </div>
      {delta && <div className={`kpi-d${good ? '' : ' neutral'}`}>{delta}</div>}
    </div>
  );
}

export default function Dashboards({ go }) {
  const [mode, setMode] = useState('daily');
  const [sku, setSku] = useState(SPARES[1].code);
  const cumulative = mode === 'cum';

  const prod = useMemo(() => {
    let cO = 0, cN = 0;
    return DAILY.map((d) => {
      cO += d.optimized; cN += d.normal;
      const o = cumulative ? cO : d.optimized;
      const n = cumulative ? cN : d.normal;
      const edge = d.day === TODAY;
      return { ...d, cOpt: cO, cNorm: cN, gap: cO - cN, oR: d.real ? o : null, nR: d.real ? n : null, oF: !d.real || edge ? o : null, nF: !d.real || edge ? n : null };
    });
  }, [cumulative]);

  const bt = useMemo(() => {
    const r = SPARES.map((s) => backtest(s.history, 6));
    const model = r.reduce((a, x) => a + x.model, 0) / r.length;
    const naive = r.reduce((a, x) => a + x.naive, 0) / r.length;
    return { precision: (1 - model) * 100, reduction: ((naive - model) / naive) * 100, smape: model * 100 };
  }, []);

  const spare = SPARES.find((s) => s.code === sku);
  const demand = useMemo(() => {
    const hist = spare.history.slice(-12);
    const f = holt(spare.history, 6);
    const rows = hist.map((v, i) => ({ label: MONTHS[(i + 11) % 12], hist: v }));
    const last = rows[rows.length - 1];
    last.fc = last.hist; last.b50 = [last.hist, last.hist]; last.b90 = [last.hist, last.hist];
    f.points.forEach((p, k) => rows.push({ label: MONTHS[(11 + k) % 12], fc: +p.mean.toFixed(2), b50: [p.lo50, p.hi50], b90: [p.lo90, p.hi90] }));
    return { rows, alpha: f.alpha, beta: f.beta, next: f.points[0] };
  }, [spare]);

  const totOpt = DAILY.reduce((a, d) => a + d.optimized, 0) * 1000;
  const totNorm = DAILY.reduce((a, d) => a + d.normal, 0) * 1000;
  const toDate = DAILY.filter((d) => d.real).reduce((a, d) => a + d.optimized, 0) * 1000;
  const nov = MONTHLY[10].value * 1000;
  const effModel = 87.4, effBase = 80.6;
  const invLast = INVENTORY[INVENTORY.length - 1];
  const invDelta = ((invLast.ia - invLast.actual) / invLast.actual) * 100;
  const fmtK = (v) => (cumulative ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M` : `${Math.round(v)} k`);

  return (
    <div className="dash">
      <div className="page-title">
        <h1 className="t-display">Diciembre 2026</h1>
        <span className="t-sub" style={{ paddingBottom: 3 }}>Datos reales hasta el día {TODAY}; el resto del mes es previsión del modelo</span>
      </div>

      <div className="kpis">
        <Kpi label="Producción estimada" value={money(totOpt)} delta={`+${pct(((totOpt - nov) / nov) * 100)} frente a noviembre`}
          info={`Suma de la producción real hasta hoy (${money(toDate)}) más la prevista para el resto del mes, valorada a precio de venta. La previsión aplica el plan de mantenimiento que recomienda el modelo.`}>
          <Spark data={prod} keys={[{ key: 'optimized', color: C_MODEL }]} />
        </Kpi>
        <Kpi label="Eficiencia OEE" value={pct(effModel)} delta={`+${(effModel - effBase).toLocaleString('es-ES')} puntos con el modelo`}
          info="OEE = disponibilidad × rendimiento × calidad. Mide qué parte del tiempo planificado la planta produce piezas buenas a la velocidad nominal. La barra gris es el OEE que habría sin aplicar las recomendaciones del modelo.">
          <div className="mini-bars">
            <i style={{ width: `${effModel}%`, background: C_MODEL }} />
            <i style={{ width: `${effBase}%`, background: C_BASE }} />
          </div>
        </Kpi>
        <Kpi label="Pérdidas evitadas" value={money(totOpt - totNorm)} delta={`+${pct(((totOpt - totNorm) / totNorm) * 100)} de producción`}
          info="Diferencia entre la producción estimada con el modelo y la que tendría la planta operando como hasta ahora (mantenimiento por calendario y reparación tras la avería). La curva es el acumulado del mes.">
          <Spark data={prod} keys={[{ key: 'gap', color: C_MODEL }]} />
        </Kpi>
        <Kpi label="Capital en repuestos" value={money(invLast.ia * 1000)} delta={`${pct(invDelta, 0).replace("-", "−")} frente a la política actual`}
          info="Valor del stock de repuestos en bodega en todas las plantas. Con la política actual se compra al llegar a un mínimo fijo; con la IA se compra según la demanda prevista y el plazo del proveedor, sin dejar sin cubrir las máquinas en riesgo.">
          <Spark data={INVENTORY} keys={[{ key: 'actual', color: C_BASE }, { key: 'ia', color: C_MODEL }]} />
        </Kpi>
        <Kpi label="Precisión del pronóstico" value={pct(bt.precision)} good={bt.reduction >= 0}
          delta={`${bt.reduction >= 0 ? '−' : '+'}${pct(Math.abs(bt.reduction), 0)} de error frente a la media móvil`}
          info={`Se entrena el modelo sin los últimos 6 meses de cada una de las ${SPARES.length} referencias y se compara su pronóstico con lo que pasó de verdad. Precisión = 100 % − sMAPE (error porcentual simétrico, ${pct(bt.smape)}). La referencia es proyectar la media de los últimos 3 meses.`}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r="16" fill="none" stroke="#efeff3" strokeWidth="5" />
            <circle cx="20" cy="20" r="16" fill="none" stroke={C_MODEL} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(bt.precision / 100) * 100.5} 100.5`} transform="rotate(-90 20 20)" />
          </svg>
        </Kpi>
      </div>

      <div className="dash-row r1">
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Producción con el modelo predictivo y sin él <Info title="Producción con y sin modelo">Valor diario de lo producido. Verde: con el plan de mantenimiento del modelo (intervenciones anticipadas en ventanas de baja carga). Gris: operación normal, donde las averías paran la línea sin aviso. A partir de hoy ambas curvas son previsiones (línea discontinua).</Info></h3>
              <p>Valor en USD. Continua real, discontinua prevista.</p>
            </div>
            <div className="end">
              <div className="legend"><span><i style={{ background: C_MODEL }} />Con modelo</span><span><i style={{ background: C_BASE }} />Normal</span></div>
              <div className="seg">
                <button className={!cumulative ? 'on' : ''} onClick={() => setMode('daily')}>Diaria</button>
                <button className={cumulative ? 'on' : ''} onClick={() => setMode('cum')}>Acumulada</button>
              </div>
            </div>
          </div>
          <div className="chart">
            <ResponsiveContainer>
              <ComposedChart data={prod} margin={{ top: 10, right: 22, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#f0f0f3" vertical={false} />
                <XAxis dataKey="day" tick={AXIS} axisLine={false} tickLine={false} interval={4} tickFormatter={(d) => `${d} dic`} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={fmtK} width={50} domain={[0, 'auto']} />
                <Tooltip content={<ProdTip cumulative={cumulative} />} cursor={{ stroke: '#d1d1d6' }} />
                <ReferenceLine x={TODAY} stroke="#d1d1d6" label={{ value: 'Hoy', fill: '#6e6e73', fontSize: 11.5, position: 'insideTopLeft' }} />
                <Area dataKey="oR" stroke={C_MODEL} strokeWidth={2.2} fill={C_MODEL} fillOpacity={0.08} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} />
                <Area dataKey="oF" stroke={C_MODEL} strokeWidth={2.2} strokeDasharray="5 4" fill={C_MODEL} fillOpacity={0.04} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} />
                <Line dataKey="nR" stroke={C_BASE} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} />
                <Line dataKey="nF" stroke={C_BASE} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Evolución del inventario <Info title="Evolución del inventario">Capital inmovilizado en repuestos al cierre de cada mes, en miles de USD. Gris: lo que habría con la política de mínimos fijos. Verde: con la reposición guiada por el pronóstico de demanda, activada en julio.</Info></h3>
              <p>Capital en repuestos, miles de USD</p>
            </div>
            <div className="end">
              <div className="legend"><span><i style={{ background: C_BASE }} />Política actual</span><span><i style={{ background: C_MODEL }} />Con IA</span></div>
            </div>
          </div>
          <div className="chart">
            <ResponsiveContainer>
              <AreaChart data={INVENTORY} margin={{ top: 64, right: 26, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#f0f0f3" vertical={false} />
                <XAxis dataKey="m" tick={AXIS} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} width={44} domain={[0, 'auto']} />
                <Tooltip content={<InvTip />} cursor={{ stroke: '#d1d1d6' }} />
                <Area dataKey="actual" stroke="#c7c7cc" strokeWidth={2.2} fill="#d1d1d6" fillOpacity={0.35} dot={{ r: 4, fill: '#fff', stroke: '#c7c7cc', strokeWidth: 2 }} isAnimationActive={false} />
                <Area dataKey="ia" stroke={C_MODEL} strokeWidth={2.6} fill={C_MODEL} fillOpacity={0.16} dot={{ r: 4.5, fill: C_MODEL, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
                <ReferenceDot x={invLast.m} y={invLast.ia} r={0} label={<Badge value={pct(invDelta, 0).replace('-', '−')} text="frente a política actual" />} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="dash-row r2">
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Pronóstico de demanda por referencia <Info title="Cómo se genera el pronóstico">Suavizado exponencial de Holt: cada mes actualiza un nivel y una tendencia a partir del consumo real y los proyecta hacia delante. α y β se eligen automáticamente minimizando el error a un mes. Las bandas son intervalos de predicción: el valor real caerá dentro de la oscura la mitad de las veces y dentro de la clara 9 de cada 10; se ensanchan porque la incertidumbre crece con el horizonte.</Info></h3>
              <p>Holt (α {demand.alpha.toFixed(2).replace('.', ',')}, β {demand.beta.toFixed(2).replace('.', ',')}), intervalos del 50 % y 90 %</p>
            </div>
            <div className="end">
              <div className="legend">
                <span><i style={{ background: C_HIST }} />Histórico</span>
                <span><i style={{ background: C_MODEL }} />Pronóstico</span>
                <span><i className="band" style={{ background: 'rgba(47,176,90,.3)' }} />50 %</span>
                <span><i className="band" style={{ background: 'rgba(47,176,90,.13)' }} />90 %</span>
              </div>
              <select className="select-mini" value={sku} onChange={(e) => setSku(e.target.value)} aria-label="Referencia">
                {SPARES.map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="chart">
            <ResponsiveContainer>
              <ComposedChart data={demand.rows} margin={{ top: 10, right: 22, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#f0f0f3" vertical={false} />
                <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={0} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} width={50} allowDecimals={false} domain={[0, 'auto']} />
                <Tooltip content={<DemandTip />} cursor={{ stroke: '#d1d1d6' }} />
                <ReferenceLine x={demand.rows[11].label} stroke="#e5e5ea" />
                <Area dataKey="b90" stroke="none" fill={C_MODEL} fillOpacity={0.13} isAnimationActive={false} activeDot={false} />
                <Area dataKey="b50" stroke="none" fill={C_MODEL} fillOpacity={0.22} isAnimationActive={false} activeDot={false} />
                <Line dataKey="hist" stroke={C_HIST} strokeWidth={2} dot={{ r: 3.5, fill: C_HIST, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                <Line dataKey="fc" stroke={C_MODEL} strokeWidth={2.4} dot={{ r: 3.5, fill: '#fff', stroke: C_MODEL, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Predicción del mes <Info title="Escenarios">Producción total de diciembre según tres supuestos. Esperado: se ejecutan las intervenciones recomendadas. Optimista: además no aparece ninguna avería nueva. Sin modelo: se mantiene la operación actual y se materializan los fallos que el modelo anticipa.</Info></h3>
              <p>Escenarios calculados por el modelo</p>
            </div>
          </div>
          <div className="scen">
            {[
              { l: 'Optimista', v: totOpt * 1.03, n: 'Sin nuevas paradas' },
              { l: 'Esperado', v: totOpt, n: 'Interviniendo BC-101 el 14 de diciembre', main: true },
              { l: 'Sin aplicar el modelo', v: totNorm, n: 'Fallo probable de BC-101 en 9 días' },
            ].map((s) => (
              <div key={s.l} className={`scen-row${s.main ? ' main' : ''}`}>
                <div className="n">{s.l}<small>{s.n}</small></div>
                <b>{money(s.v)}</b>
              </div>
            ))}
          </div>
          <div className="scen-foot">
            <button className="btn green" onClick={() => go({ page: 'maquina', machine: 'BC-101', plant: 'A' })}>Ver BC-101</button>
            <span className="t-label">Diciembre para {spare.code}: {demand.next.mean.toFixed(0)} u, entre {demand.next.lo90.toFixed(0)} y {demand.next.hi90.toFixed(0)}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
