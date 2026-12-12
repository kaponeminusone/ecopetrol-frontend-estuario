import { useState } from 'react';
import { Pin, PinOff, X, ArrowUpRight, Copy, Maximize2, Minimize2, Wrench, TriangleAlert } from 'lucide-react';
import { MACHINE_TYPES, ALL_MACHINES, ACTION_TXT, OPP_TXT, AS_OF, DATA_END } from '../data';
import { useApi } from '../api/hooks';
import Info from './Info';
import { State, money, num, fmtDate, fmtMonth, LabelChip, ago } from './ui';
import { DemandChart, PendingData } from './charts';
import LiveCascade from './LiveCascade';
import { CAUSE_TXT } from '../api/live';

const SOURCE_TXT = { empirical: 'empírico (OC recibidas)', nominal: 'nominal del catálogo', not_available: 'no disponible' };

// Proveedor habitual + alternativos de la misma familia (HIPOTÉTICO)
function SupplierOptions({ code, go }) {
  const { data, loading } = useApi(code ? `/api/materials/${code}/suppliers` : null);
  if (loading || !data) return <dd><small>{loading ? 'Cargando…' : ''}</small></dd>;
  const alts = data.alternatives.slice(0, 2);
  return (
    <dd>
      <small>
        Alternativos <LabelChip label="HIPOTÉTICO" />:{' '}
        {alts.length ? alts.map((a, i) => (
          <span key={a.supplier_id}>
            {i ? ', ' : ''}
            <button className="link" onClick={() => go?.({ page: 'proveedores', supplier: a.supplier_id })} title={a.note}>{a.supplier_id}</button>
            {a.lead_time_p50_days != null && ` (${num(a.lead_time_p50_days)} d)`}
          </span>
        )) : 'ninguno en la familia'}
      </small>
    </dd>
  );
}

// Repuesto en la capa en vivo: consumo por la parada, stock restante, acción recalculada con s/S de P2 y ETA
function LiveSpare({ m, go }) {
  const sp = m.live?.spare;
  if (!sp) return null;
  const unit = sp.unit;
  const changed = sp.action !== sp.batch_action;
  return (
    <div className="live-spare">
      <div className="ls-head"><b>Repuesto en la simulación</b> <LabelChip label="SIMULACIÓN" /></div>
      <dl className="kv-grid kv" style={{ margin: 0 }}>
        <div>
          <dt>Consumido</dt>
          <dd>{sp.consumed ? `${num(sp.consumed)} ${unit}` : 'Nada'}</dd>
          <dd><small>{sp.material_id}{sp.shortage ? `, ${num(sp.shortage)} sin stock` : ''}</small></dd>
        </div>
        <div>
          <dt>Stock ahora</dt>
          <dd>{sp.stock != null ? `${num(sp.stock)} ${unit}` : <span className="m-null">Datos insuficientes</span>}</dd>
          <dd><small>{sp.stock_initial != null ? `${num(sp.stock_initial)} al cierre` : ''}{sp.position != null ? `, posición ${num(sp.position)}` : ''}</small></dd>
        </div>
        <div>
          <dt>Acción recalculada</dt>
          <dd style={{ color: sp.action === 'order' ? '#c26a00' : undefined }}>{sp.action ? ACTION_TXT[sp.action] ?? sp.action : '—'}{sp.suggested_qty && sp.action !== 'none' ? ` ${num(sp.suggested_qty)} ${unit}` : ''}</dd>
          <dd><small>{changed ? `Antes: ${ACTION_TXT[sp.batch_action] ?? sp.batch_action ?? '—'}` : 'Sin cambio frente al batch'}{sp.s != null ? `; s ${num(sp.s)}, S ${num(sp.S)}` : ''}</small></dd>
        </div>
        <div>
          <dt>Repuesto disponible</dt>
          <dd>{sp.eta_days == null ? '—' : sp.eta_days === 0 ? 'Ya (de bodega)' : `En ${num(sp.eta_days)} días`}</dd>
          <dd><small>{sp.eta_days > 0 ? `LT P50 de ${sp.supplier_id ?? 'el habitual'}` : sp.eta_days === 0 ? 'Se toma de la bodega' : 'Sin parada por daño'}</small></dd>
        </div>
        {sp.fallback && sp.eta_days > 0 && (
          <div className="full">
            <dt>Proveedor alternativo <LabelChip label="HIPOTÉTICO" /></dt>
            <dd><button className="link" onClick={() => go?.({ page: 'proveedores', supplier: sp.fallback.supplier_id })}>{sp.fallback.supplier_id}</button> en {num(sp.fallback.lead_time_p50_days)} días (P50), {num(sp.eta_days - sp.fallback.lead_time_p50_days)} días antes</dd>
            <dd><small>Mismo tipo de material y plazo menor; nunca le ha vendido este material.</small></dd>
          </div>
        )}
        {sp.eta_days > 0 && m.openOrders.length > 0 && (
          <div className="full">
            <dt>OC abierta <LabelChip label="OBSERVADO" /></dt>
            <dd>{m.openOrders.map((o, i) => <span key={o.po_id}>{i ? ', ' : ''}<button className="link" onClick={() => go?.({ page: 'historial', wo: o.po_id })}>{o.po_id}</button> {num(o.ordered_qty)} {unit} prometidas para el {fmtDate(o.promised_on)}</span>)}</dd>
            <dd><small>Puede cubrir la parada antes que una compra nueva; el plazo de arriba es el de una compra nueva.</small></dd>
          </div>
        )}
        {sp.note && <div className="full"><dd><small>{sp.note}</small></dd></div>}
      </dl>
    </div>
  );
}

function ModelCard({ code }) {
  const { data } = useApi(code ? `/api/materials/${code}` : null);
  const pol = data?.policies?.find((p) => p.scenario === 'P2');
  const prof = data?.demand_profile;
  const PATTERN = { smooth: 'suave', erratic: 'errática', intermittent: 'intermitente', lumpy: 'irregular', no_demand: 'sin demanda', insufficient_history: 'historia insuficiente' };
  return (
    <div className="metric-row">
      <div><b>{pol?.forecast_model ?? '—'}</b><span>Modelo de demanda P2</span></div>
      <div><b>{pol?.service_level_target != null ? `${num(pol.service_level_target * 100)} %` : '—'}</b><span>Nivel de servicio</span></div>
      <div><b>{prof ? PATTERN[prof.pattern] ?? prof.pattern : '—'}</b><span>Patrón de demanda</span></div>
    </div>
  );
}

export default function MachineInfo({ machine: m, part: partId, go, clock, pinned, onPin, onClose, onExpand, expanded, onRepair, className = '', style }) {
  const [copied, setCopied] = useState(false);
  const part = m.components.find((c) => c.id === partId) ?? m.worst;
  const similar = ALL_MACHINES.filter((x) => x.equipmentType === m.equipmentType && x.id !== m.id);
  const s = m.material;
  const rec = s?.rec;
  const inStock = s?.qty != null && s.qty > 0;

  return (
    <aside className={`sheet ${className}${expanded ? ' wide' : ''}`} style={style} aria-label={`Ficha de ${m.tag}`}>
      <div className="sheet-head">
        <div className="titles">
          <div className="tag">{m.tag}, {m.area}</div>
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
        {m.downSince && (
          <div className="context-note down">
            <b>Parada{m.live?.cause ? ` ${CAUSE_TXT[m.live.cause]}` : ''} desde {ago(m.downSince, clock ?? new Date())}</b> <LabelChip label="SIMULACIÓN" />
            <div style={{ marginTop: 4 }}>
              {m.live?.cause === 'cascade' ? <>Arrastrada por <b>{m.live.cascade_from}</b> (grafo HIPOTÉTICO); vuelve a marcha cuando ese equipo se repare. No consume repuesto.</>
                : m.live?.cause === 'communication_loss' ? <>El dispositivo <b>{m.live.device_id}</b> dejó de enviar latidos; el equipo se da por parado hasta que vuelva. No consume repuesto.</>
                : m.live ? <>{m.live.component ? `Pieza dañada: ${(m.components.find((c) => c.id === m.live.component)?.name ?? m.live.component).toLowerCase()}. ` : ''}{m.live.spare.eta_days === 0 ? `Se tomó ${num(m.live.spare.consumed)} ${m.live.spare.unit} de ${m.live.spare.material_id} de la bodega: la reparación puede empezar ya.` : m.live.spare.eta_days != null ? `Sin stock de ${m.live.spare.material_id}: llega en ${num(m.live.spare.eta_days)} días (P50 del proveedor habitual).` : `Sin stock ni lead time conocido para ${m.live.spare.material_id}.`}</>
                : <>Se necesita {s ? <b>{s.code}</b> : 'el repuesto'}:{' '}
                  {inStock ? `hay ${num(s.qty)} ${s.unit} en bodega, la reparación puede empezar ya.` : s?.lead != null ? `sin stock; el proveedor tarda ${num(s.lead)} días (P50), hasta ${num(s.leadP90)} en el peor caso.` : 'sin stock y sin lead time conocido.'}</>}
              {' '}No cambia P0/P1/P2 ni los KPIs.
            </div>
            {onRepair && m.live?.cause !== 'cascade' && m.live?.cause !== 'communication_loss' && <button className="btn" style={{ marginTop: 8 }} onClick={() => onRepair(m.id)}><Wrench size={14} /> Marcar como reparada</button>}
          </div>
        )}

        <div className="sheet-cols">
        <div className="sheet-col">
        <section className="sec">
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div>
              <dt>Equipo</dt>
              <dd>
                <button className="link" onClick={() => { navigator.clipboard?.writeText(m.tag); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                  {m.tag} <Copy size={12} />
                </button>
                {copied && <small> copiado</small>}
              </dd>
            </div>
            <div><dt>Tipo de equipo</dt><dd>{m.equipmentType}</dd><dd><small>Modelo 3D de referencia: {MACHINE_TYPES[m.type].label.toLowerCase()}</small></dd></div>
            <div><dt>Equipos del mismo tipo</dt><dd>{similar.length ? similar.length : 'Ninguno'}</dd></div>
            <div><dt>Estado</dt><dd><State machine={m} /></dd><dd><small>{m.risk.reason}</small></dd></div>
          </dl>
        </section>

        <section className="sec">
          <h3 className="sec-title">Repuesto
            <Info title="Repuesto del equipo">El catálogo liga cada equipo a un material (Catalogo.id_equipo: ACT-007 ↔ MAT-007). El stock es el físico al cierre de {fmtMonth(DATA_END, true)} (OBSERVADO). s es el punto de pedido y S el máximo de la política P2 al {fmtDate(AS_OF)} (PREDICCIÓN): si la posición (físico + OC abiertas) llega a s, se pide hasta S.</Info>
            {s && <span className="end">{s.code}</span>}
          </h3>
          {s ? (
            <dl className="kv-grid kv" style={{ margin: 0 }}>
              <div className="full">
                <dt>Material</dt>
                <dd><button className="link" onClick={() => go?.({ page: 'inventario', spare: s.code })}>{s.name} <ArrowUpRight size={13} /></button></dd>
                <dd><small>Pieza resaltada: {part.name.toLowerCase()} (referencia visual)</small></dd>
              </div>
              <div>
                <dt>Stock <LabelChip label="OBSERVADO" /></dt>
                <dd>{s.qty != null ? `${num(s.qty)} ${s.unit}` : <span className="m-null">Datos insuficientes</span>}</dd>
                <dd><small>{s.position != null ? `Posición ${num(s.position)} con OC abiertas` : ''}</small></dd>
              </div>
              <div>
                <dt>s / S <LabelChip label="PREDICCIÓN" /></dt>
                <dd>{s.s != null ? `${num(s.s)} / ${num(s.S)}` : <span className="m-null">Sin política</span>}</dd>
                <dd><small>{rec?.reference_rule?.pp != null ? `Regla vigente: PP ${num(rec.reference_rule.pp)}, SM ${num(rec.reference_rule.sm)}` : ''}</small></dd>
              </div>
              <div>
                <dt>Acción sugerida</dt>
                <dd style={{ color: s.action === 'order' ? '#c26a00' : undefined }}>{s.action ? ACTION_TXT[s.action] : '—'}{s.action === 'order' && s.suggested ? ` ${num(s.suggested)} ${s.unit}` : ''}</dd>
                <dd><small>{s.orderBy ? `Antes del ${fmtDate(s.orderBy)}` : ''}{s.value ? `${s.orderBy ? ', ' : ''}${money(s.value)}` : ''}</small></dd>
                {s.approval && <dd><small style={{ color: '#c26a00' }}><TriangleAlert size={11} /> Requiere aprobación técnica</small></dd>}
              </div>
              <div>
                <dt>Reposición estimada</dt>
                <dd>{inStock ? 'Inmediata' : s.lead != null ? `${num(s.lead)} días` : '—'}</dd>
                <dd><small>{inStock ? `${num(s.qty)} en bodega` : s.lead != null ? `P90 ${num(s.leadP90)} días, ${SOURCE_TXT[s.leadSource] ?? ''}` : ''}</small></dd>
              </div>
              <div className="full">
                <dt>Proveedor habitual</dt>
                <dd>{s.supplier ? <button className="link" onClick={() => go?.({ page: 'proveedores', supplier: s.supplier })}>{s.supplier}</button> : '—'}</dd>
                <SupplierOptions code={s.code} go={go} />
              </div>
              {s.opps.length > 0 && (
                <div className="full">
                  <dt>Oportunidades al cierre</dt>
                  <dd><small>{s.opps.map((o) => OPP_TXT[o.type]).join(', ')}</small></dd>
                </div>
              )}
            </dl>
          ) : <span className="t-sub">Sin material asociado en el catálogo</span>}
          {(m.live?.spare?.consumed > 0 || m.live?.spare?.shortage > 0 || (m.downSince && m.live?.cause === 'damage')) && <LiveSpare m={m} go={go} />}
        </section>

        <section className="sec">
          <h3 className="sec-title">Mantenimiento <Info title="Mantenimiento">De la hoja Planes del Excel: mantenimientos programados y paradas de planta que consumen el material del equipo. Las OC abiertas vienen de la hoja Compras.</Info></h3>
          <dl className="kv-grid kv" style={{ margin: 0 }}>
            <div>
              <dt>Último plan ejecutado</dt>
              <dd>{m.lastPlan ? fmtDate(m.lastPlan.executed_on) : 'Ninguno'}</dd>
              {m.lastPlan && <dd><button className="link" style={{ fontSize: 12.5 }} onClick={() => go?.({ page: 'historial', wo: m.lastPlan.plan_id })}>{m.lastPlan.plan_id}</button> <small>{m.lastPlan.plan_type.toLowerCase()}</small></dd>}
            </div>
            <div>
              <dt>Planes pendientes</dt>
              <dd>{m.pendingPlans.length || 'Ninguno'}</dd>
              {m.pendingPlans[0] && <dd><small>Próximo {fmtDate(m.pendingPlans[0].scheduled_on)}, {num(m.pendingPlans[0].planned_qty)} {s?.unit}</small></dd>}
            </div>
            <div className="full">
              <dt>OC abiertas</dt>
              <dd>{m.openOrders.length ? m.openOrders.map((o, i) => <span key={o.po_id}>{i ? ', ' : ''}<button className="link" onClick={() => go?.({ page: 'historial', wo: o.po_id })}>{o.po_id}</button> <small>{num(o.ordered_qty)} el {fmtDate(o.promised_on)}</small></span>) : 'Ninguna'}</dd>
            </div>
          </dl>
        </section>
        </div>

        <div className="sheet-col">
        <section className="sec">
          <h3 className="sec-title">Demanda y pronóstico <Info title="Demanda y pronóstico">Barras: demanda mensual observada del material (incluye la no atendida). Línea gris: stock al cierre de cada mes. Línea verde: pronóstico que usó la política en el período de prueba (dic 2025 – nov 2026), calculado solo con datos anteriores a cada mes; la banda es el rango q10–q90 cuando el modelo es cuantílico.</Info><span className="end">{s ? `${s.code}, ${s.unit}` : ''}</span></h3>
          {s ? <DemandChart code={s.code} height={130} /> : <span className="t-sub">Sin datos</span>}
        </section>

        <section className="sec">
          <h3 className="sec-title">Modelo de demanda <Info title="Modelo de demanda">Modelo de pronóstico que eligió P2 para este material según su patrón de demanda (validación temporal: se entrena con datos hasta nov 2025 y se evalúa en meses que el modelo nunca vio). El nivel de servicio es la probabilidad objetivo de no quedarse sin stock durante el lead time.</Info></h3>
          {s ? <ModelCard code={s.code} /> : <span className="t-sub">Sin datos</span>}
        </section>

        <section className="sec">
          <h3 className="sec-title">Condición y vida útil</h3>
          <PendingData ids={['survival', 'health_score']}>El Excel no trae sensores ni historial de fallas: no se estima salud ni vida útil. Lo que se muestra como parada o salud viene de la capa de simulación (teléfono o ESP32), no de datos reales.</PendingData>
        </section>
        </div>
        </div>

        <section className="sec sec-full">
          <h3 className="sec-title">Cascada <Info title="Cascada HIPOTÉTICA">El Excel no relaciona equipos entre sí. El grafo está declarado a mano según cómo suelen conectarse estos equipos (motor → bomba, bomba → intercambiador…), rotulado HIPOTÉTICO. Arista dura: si el de arriba se detiene, el de abajo también. Arista blanda: el de abajo pierde factor × (100 − salud del de arriba) de salud, un solo nivel.</Info></h3>
          <LiveCascade machine={m} go={go} />
        </section>
      </div>
    </aside>
  );
}
