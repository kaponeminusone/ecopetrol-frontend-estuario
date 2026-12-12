import { ComposedChart, Bar, Line, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { useApi } from '../api/hooks';
import { PENDING_MODULES } from '../data';
import { fmtMonth, num, LabelChip } from './ui';

const AXIS = { fill: '#a1a1a6', fontSize: 10 };

// Pronóstico del backtest que usa la política: P2 si existe, si no P1
function pickForecasts(forecasts) {
  const p2 = forecasts.filter((f) => f.used_in?.includes('P2'));
  return p2.length ? p2 : forecasts.filter((f) => f.used_in?.includes('P1'));
}

function DemandTip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tt">
      <div className="h"><span>{fmtMonth(p.month, true)}</span></div>
      {p.demand != null && <div className="r"><i style={{ background: '#3a3a3c' }} />Demanda<b>{num(p.demand, 1)} {unit}</b></div>}
      {p.stock != null && <div className="r"><i style={{ background: '#a1a1a6' }} />Stock al cierre<b>{num(p.stock)}</b></div>}
      {p.fc != null && <div className="r"><i style={{ background: 'var(--data-green)' }} />Pronóstico ({p.model})<b>{num(p.fc, 2)}</b></div>}
      {p.band && <div className="r"><i style={{ background: 'var(--data-green-soft)' }} />Banda q10–q90<b>{num(p.band[0], 1)}–{num(p.band[1], 1)}</b></div>}
    </div>
  );
}

// Demanda observada (barras) + stock al cierre + pronóstico del período de prueba con banda q10–q90
export function DemandChart({ code, months = 24, height = 150, showLegend = true }) {
  const { data, loading, error } = useApi(code ? `/api/materials/${code}/series` : null);
  if (loading) return <div className="chart-ph" style={{ height }}>Cargando serie…</div>;
  if (error || !data) return <div className="chart-ph" style={{ height }}>{error ? error.message : 'Sin serie'}</div>;
  const fc = Object.fromEntries(pickForecasts(data.forecasts).map((f) => [f.month, f]));
  const obs = data.observed.slice(-months);
  if (!obs.length) return <div className="chart-ph" style={{ height }}>Material nuevo: sin historial de demanda</div>;
  const rows = obs.map((o) => {
    const f = fc[o.month];
    return {
      month: o.month, demand: o.demand, stock: o.closing_stock,
      fc: f?.mean ?? null, model: f?.model, band: f && f.q10 != null && f.q90 != null ? [f.q10, f.q90] : null,
    };
  });
  const hasFc = rows.some((r) => r.fc != null);
  const hasBand = rows.some((r) => r.band);
  const testStart = rows.find((r) => r.fc != null)?.month;
  const noDemand = rows.every((r) => !r.demand);
  return (
    <>
      {(noDemand || !hasFc) && (
        <p className="chart-note">
          {noDemand ? `Sin demanda en los últimos ${rows.length} meses (ceros observados, no faltantes).` : ''}
          {!hasFc ? ' Sin pronóstico: datos insuficientes para el modelo.' : ''}
        </p>
      )}
      <div style={{ height, marginLeft: -8 }}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barCategoryGap={2}>
            <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} interval={Math.ceil(rows.length / 6) - 1} tickFormatter={(m) => fmtMonth(m)} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
            <Tooltip content={<DemandTip unit={data.unit} />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
            {testStart && <ReferenceLine x={testStart} stroke="#c7c7cc" strokeDasharray="3 3" label={{ value: 'Prueba', fill: '#a1a1a6', fontSize: 10, position: 'insideTopLeft' }} />}
            {hasBand && <Area dataKey="band" stroke="none" fill="var(--data-green)" fillOpacity={0.14} isAnimationActive={false} connectNulls={false} />}
            <Bar dataKey="demand" fill="#3a3a3c" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Line dataKey="stock" type="stepAfter" stroke="#a1a1a6" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            {hasFc && <Line dataKey="fc" stroke="var(--data-green)" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls={false} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {showLegend && (
        <div className="legend" style={{ marginTop: 6 }}>
          <span><i style={{ background: '#3a3a3c' }} />Demanda <LabelChip label="OBSERVADO" /></span>
          <span><i style={{ background: '#a1a1a6' }} />Stock al cierre</span>
          {hasFc && <span><i style={{ background: 'var(--data-green)' }} />Pronóstico{hasBand ? ' y banda q10–q90' : ''} <LabelChip label="PREDICCIÓN" /></span>}
        </div>
      )}
    </>
  );
}

// Tarjeta «Pendiente de datos» con los insumos que faltan (de /api/meta → modules)
export function PendingData({ ids, title, children }) {
  const mods = PENDING_MODULES.filter((m) => !ids || ids.includes(m.id));
  return (
    <div className="pending">
      <b>{title ?? 'Pendiente de datos'}</b>
      {children && <p>{children}</p>}
      {mods.map((m) => (
        <div key={m.id} className="pending-mod">
          <span>{m.name}</span>
          {m.missing_inputs && <small>Falta: {m.missing_inputs.join(', ')}</small>}
        </div>
      ))}
    </div>
  );
}
