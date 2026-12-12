import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ShoppingCart, Lock, Download, ArrowUp, ArrowDown, X, ChevronDown, ChevronUp, TriangleAlert, FileSpreadsheet } from 'lucide-react';
import { SPARES, MACHINE_TYPES, modelCaption, ACTION_TXT, OPP_TXT, AS_OF, DATA_END, findMachine } from '../data';
import { url } from '../api/client';
import { MachineView } from '../three/Models';
import { money, cop, num, fmtDate, fmtMonth, LabelChip } from '../components/ui';
import { DemandChart } from '../components/charts';
import Info from '../components/Info';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const partName = (s) => MACHINE_TYPES[s.type].parts.find((p) => p.id === s.part)?.name ?? s.part;
const hasOpp = (s, t) => s.opps.some((o) => o.type === t);

const SMART = [
  { id: 'pedir', label: 'Pedir ya', test: (s) => s.action === 'order', hint: 'La recomendación P2 al 1 dic 2026 es pedir: la posición está en o bajo s' },
  { id: 'ruptura', label: 'Riesgo de ruptura A/B', test: (s) => hasOpp(s, 'stockout_risk_ab'), hint: 'Probabilidad > 5 % de que la demanda en el lead time supere la posición' },
  { id: 'oc', label: 'Revisar OC', test: (s) => s.action === 'review_open_order' || hasOpp(s, 'unnecessary_open_order'), hint: 'OC abierta que deja la posición sobre S' },
  { id: 'exceso', label: 'Reducir o exceso', test: (s) => s.action === 'reduce' || hasOpp(s, 'excess'), hint: 'Stock sobre S de la política o sobre los planes abiertos' },
  { id: 'sinmov', label: 'Sin movimiento 6 m', test: (s) => hasOpp(s, 'no_movement'), hint: 'Stock > 0 y consumo 0 en los últimos 6 meses' },
  { id: 'lento', label: 'Reposición lenta', test: (s) => s.leadP90 != null && s.leadP90 > 120, hint: 'Lead time P90 mayor a 120 días' },
  { id: 'aprob', label: 'Aprobación técnica', test: (s) => s.approval, hint: 'Material crítico cuyo cambio de parámetros requiere aprobación técnica' },
];

const COLS = [
  { id: 'code', label: 'Material', get: (s) => s.code },
  { id: 'cls', label: 'Clase', get: (s) => s.cls },
  { id: 'equip', label: 'Equipo', get: (s) => s.equipmentId ?? 'zz' },
  { id: 'supplier', label: 'Proveedor', get: (s) => s.supplier ?? '' },
  { id: 'qty', label: 'Stock / s · S', get: (s) => (s.qty == null ? Infinity : s.s ? s.qty / Math.max(1, s.s) : s.qty + 1000), right: true },
  { id: 'lead', label: 'Lead time', get: (s) => s.lead ?? Infinity, right: true },
  { id: 'action', label: 'Acción P2', get: (s) => ({ order: 0, review_open_order: 1, reduce: 2, none: 3 }[s.action] ?? 4) },
];

export default function Inventario({ go, focus }) {
  const [q, setQ] = useState('');
  const [smart, setSmart] = useState(() => new Set(focus.filter ? [focus.filter] : []));
  const [cls, setCls] = useState('');
  const [sort, setSort] = useState({ col: 'action', dir: 1 });
  const [checked, setChecked] = useState(new Set());
  const [active, setActive] = useState(focus.spare ?? null);
  const [toast, setToast] = useState(null);
  const [dockMin, setDockMin] = useState(false);
  const searchRef = useRef();

  useEffect(() => { if (focus.spare) setActive(focus.spare); }, [focus.spare]);
  useEffect(() => { if (focus.filter) setSmart(new Set([focus.filter])); }, [focus.filter]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'f' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !e.ctrlKey) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); } }, [toast]);

  const rows = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const list = SPARES.filter((s) => {
      const hay = norm([s.code, s.name, s.family, s.supplier, s.equipmentId, s.equipmentType, `clase ${s.cls}`].join(' '));
      if (!tokens.every((t) => hay.includes(t))) return false;
      if (cls && s.cls !== cls) return false;
      for (const id of smart) if (!SMART.find((f) => f.id === id).test(s)) return false;
      return true;
    });
    const col = COLS.find((c) => c.id === sort.col);
    return [...list].sort((a, b) => {
      const va = col.get(a), vb = col.get(b);
      return (va > vb ? 1 : va < vb ? -1 : a.code.localeCompare(b.code)) * sort.dir;
    });
  }, [q, smart, cls, sort]);

  const toggle = (set, setter, v) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); };
  const allChecked = rows.length > 0 && rows.every((r) => checked.has(r.code));
  const sel = SPARES.filter((s) => checked.has(s.code));
  const toOrder = sel.filter((s) => s.action === 'order' && s.suggested);
  const orderValue = toOrder.reduce((a, s) => a + (s.value ?? 0), 0);
  const current = SPARES.find((s) => s.code === active) ?? rows[0];
  const capital = SPARES.reduce((a, s) => a + (s.capital ?? 0), 0);
  const nOrder = SPARES.filter((s) => s.action === 'order').length;

  const exportCsv = () => {
    const list = sel.length ? sel : rows;
    const head = 'Codigo;Material;Clase;Equipo;Proveedor;Stock;s;S;LeadP50;Accion;Cantidad;Fecha limite\n';
    const body = list.map((s) => [s.code, s.name, s.cls, s.equipmentId ?? '', s.supplier ?? '', s.qty ?? '', s.s ?? '', s.S ?? '', s.lead ?? '', s.action ? ACTION_TXT[s.action] : '', s.suggested ?? '', s.orderBy ?? ''].join(';')).join('\n');
    const href = URL.createObjectURL(new Blob(['﻿' + head + body], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href, download: 'inventario.csv' }).click();
    URL.revokeObjectURL(href);
    setToast(`Exportadas ${list.length} referencias`);
  };

  return (
    <div className="inv">
      <div className="page-title">
        <h1 className="t-display">Inventario</h1>
        <span className="t-sub" style={{ paddingBottom: 3 }}>
          {SPARES.length} materiales, {nOrder} para pedir al {fmtDate(AS_OF)}, {cop(capital)} en bodega al cierre de {fmtMonth(DATA_END, true)}
        </span>
        <div className="sel-bar">
          <a className="btn" href={url('/api/recommendations/export', { scenario: 'P2' })} title="CSV oficial de compras sugeridas P2 (backend)"><FileSpreadsheet size={15} /> Compras sugeridas</a>
          <button className="btn" onClick={exportCsv} title="Exporta la vista filtrada"><Download size={15} /> Exportar vista</button>
        </div>
      </div>

      <div className="inv-tools">
        <div className="search">
          <Search size={16} />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, material, proveedor o equipo, por ejemplo ACT-007 rodamiento" />
          {q ? <button className="clear icon-btn" style={{ width: 26, height: 26, right: 8 }} onClick={() => setQ('')} aria-label="Limpiar"><X size={14} /></button> : <span className="kbd">F</span>}
        </div>
        <div className="chips">
          {SMART.map((f) => (
            <button key={f.id} className={`chip${smart.has(f.id) ? ' on' : ''}`} onClick={() => toggle(smart, setSmart, f.id)} title={f.hint}>
              {f.label} <span className="n">{SPARES.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        <select className="select-mini" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Clase" style={{ marginLeft: 'auto' }}>
          <option value="">Todas las clases</option>
          {['A', 'B', 'C', 'D', 'E'].map((c) => <option key={c} value={c}>Clase {c}</option>)}
        </select>
      </div>

      <div className="inv-body">
        <div className="table-area">
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th style={{ width: 40 }} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" className="cb" checked={allChecked} onChange={() => setChecked(allChecked ? new Set() : new Set(rows.map((r) => r.code)))} aria-label="Seleccionar todo" />
                </th>
                {COLS.map((c) => (
                  <th key={c.id} className={c.right ? 'r' : ''} onClick={() => setSort((s) => ({ col: c.id, dir: s.col === c.id ? -s.dir : 1 }))}>
                    {c.label} {sort.col === c.id && (sort.dir > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const low = s.qty != null && s.s != null && s.qty <= s.s;
                const scale = Math.max(1, s.S ?? 0, s.qty ?? 0);
                return (
                  <tr key={s.code} className={`${current?.code === s.code ? 'on' : ''}${checked.has(s.code) ? ' checked' : ''}`} onClick={() => setActive(s.code)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="cb" checked={checked.has(s.code)} onChange={() => toggle(checked, setChecked, s.code)} aria-label={`Seleccionar ${s.code}`} /></td>
                    <td style={{ fontWeight: 560 }}>{s.name}<div className="t-label">{s.code}, {s.family.toLowerCase()}, {s.unit}</div></td>
                    <td><span className={`cls cls-${s.cls}`}>{s.cls}</span></td>
                    <td style={{ color: 'var(--ink-2)' }}>{s.equipmentId ? <>{s.equipmentId}<div className="t-label">{s.equipmentType}</div></> : <span style={{ color: 'var(--ink-3)' }}>Sin equipo</span>}</td>
                    <td style={{ color: 'var(--ink-2)' }}>{s.supplier ?? '—'}</td>
                    <td className="r">
                      {s.qty == null ? <span className="m-null">Sin historia</span> : (
                        <span className="qty">
                          <span style={{ fontWeight: 600, color: s.qty === 0 ? 'var(--crit)' : low ? '#c26a00' : 'var(--ink)' }}>{num(s.qty)}</span>
                          <span style={{ color: 'var(--ink-3)' }}>{s.s != null ? `${num(s.s)} · ${num(s.S)}` : '—'}</span>
                          <span className="meter sS">
                            <i style={{ width: `${Math.min(100, (s.qty / scale) * 100)}%`, background: s.qty === 0 ? 'var(--crit)' : low ? 'var(--warn)' : s.S != null && s.qty > s.S ? 'var(--watch)' : 'var(--good)' }} />
                            {s.s != null && <b style={{ left: `${(s.s / scale) * 100}%` }} />}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="r" style={{ color: s.leadP90 > 120 ? '#c26a00' : 'var(--ink-2)' }}>{s.lead != null ? `${num(s.lead)} d` : '—'}</td>
                    <td>
                      {s.action === 'order' ? <span className="act order">Pedir {num(s.suggested)}</span>
                        : s.action === 'review_open_order' ? <span className="act review">Revisar OC</span>
                          : s.action === 'reduce' ? <span className="act reduce">Reducir</span>
                            : s.action === 'none' ? <span className="act">Sin acción</span> : <span className="m-null">Sin datos</span>}
                      {s.approval && <TriangleAlert size={12} style={{ color: '#c26a00', marginLeft: 6, verticalAlign: -1 }} aria-label="Requiere aprobación técnica" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <div className="t-sub" style={{ padding: 40, textAlign: 'center' }}>Ningún material coincide. Quita algún filtro o cambia la búsqueda.</div>}
        </div>
        {sel.length > 0 && (
          <SelectionDock
            sel={sel}
            min={dockMin}
            setMin={setDockMin}
            onRemove={(code) => toggle(checked, setChecked, code)}
            onClear={() => setChecked(new Set())}
            onOrder={() => setToast(`Solicitud de pedido preparada: ${toOrder.length} materiales por ${money(orderValue)} (local, sin enviar al ERP)`)}
            onReserve={() => setToast(`${sel.length} materiales reservados (nota local del navegador)`)}
            onExport={exportCsv}
            toOrder={toOrder}
            orderValue={orderValue}
          />
        )}
        </div>

        {current ? <Preview s={current} go={go} /> : <div />}
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

// Panel de selección flotante: aparece al marcar filas, se minimiza a una barra
function SelectionDock({ sel, min, setMin, onRemove, onClear, onOrder, onReserve, onExport, toOrder, orderValue }) {
  const value = sel.reduce((a, s) => a + (s.capital ?? 0), 0);
  return (
    <div className="dock" role="region" aria-label="Selección">
      <div className="dock-head" onClick={() => setMin(!min)}>
        <b>{sel.length} {sel.length === 1 ? 'seleccionado' : 'seleccionados'}</b>
        <span>{cop(value)} en bodega</span>
        <div className="tools">
          <button className="icon-btn" onClick={(e) => { e.stopPropagation(); setMin(!min); }} title={min ? 'Expandir' : 'Minimizar'}>{min ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</button>
          <button className="icon-btn" onClick={(e) => { e.stopPropagation(); onClear(); }} title="Cancelar selección"><X size={17} /></button>
        </div>
      </div>
      {!min && (
        <>
          <div className="dock-list">
            {sel.map((s) => (
              <div key={s.code} className="dock-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 560, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
                  <small>{s.code}, {s.action ? ACTION_TXT[s.action].toLowerCase() : 'sin datos'}</small>
                </div>
                <div className="q">{s.action === 'order' ? <><b style={{ color: '#c26a00' }}>{num(s.suggested)}</b> {s.unit}</> : <>{num(s.qty)} en stock</>}</div>
                <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => onRemove(s.code)} title="Quitar de la selección"><X size={14} /></button>
              </div>
            ))}
          </div>
          <div className="dock-sum"><span>Cantidades de P2 <LabelChip label="PREDICCIÓN" /></span><span>Para pedir: <b>{toOrder.length}</b>{toOrder.length ? <> por <b>{money(orderValue)}</b></> : null}</span></div>
          <div className="dock-actions">
            <button className="btn green" disabled={!toOrder.length} onClick={onOrder}><ShoppingCart size={15} /> Preparar pedido</button>
            <button className="btn" onClick={onReserve}><Lock size={15} /> Reservar</button>
            <button className="btn" onClick={onExport} title="Exportar la selección"><Download size={15} /></button>
          </div>
        </>
      )}
    </div>
  );
}

function Preview({ s, go }) {
  const machine = s.equipmentId ? findMachine(s.equipmentId) : null;
  const open = s.orders.filter((o) => o.status === 'Abierta');
  const lastPo = [...s.orders].filter((o) => o.status === 'Recibida').slice(-1)[0];
  const pending = s.plans.filter((p) => p.status === 'Pendiente');
  return (
    <aside className="preview">
      <div className="view-box">
        <MachineView key={s.code} className="view" type={s.type} id={s.code} explode={0.7} selected={s.part} spin={0.25} liveShadow={false} margin={1.04} />
      </div>
      <div className="t-label" style={{ marginTop: 4 }}>
        {s.code}, clase {s.cls}, {s.family.toLowerCase()}. {s.modelIsReference ? 'Sin equipo asociado: se muestra como caja de almacenamiento' : MACHINE_TYPES[s.type].faithful ? `${partName(s)} de la ${MACHINE_TYPES[s.type].label.replace(/^(\S+)/, (w) => w.toLowerCase())} (modelo fiel)` : modelCaption(s.type)}
      </div>
      <h2 className="t-title" style={{ margin: '4px 0 14px' }}>{s.name}</h2>
      <dl className="kv-grid kv" style={{ margin: 0 }}>
        <div><dt>Stock <LabelChip label="OBSERVADO" /></dt><dd>{s.qty != null ? `${num(s.qty)} ${s.unit}` : <span className="m-null">Sin historia</span>}</dd>{s.position != null && <dd><small>Posición {num(s.position)} con OC</small></dd>}</div>
        <div><dt>s / S <LabelChip label="PREDICCIÓN" /></dt><dd>{s.s != null ? `${num(s.s)} / ${num(s.S)}` : '—'}</dd>{s.rec?.reference_rule?.pp != null && <dd><small>Vigente PP {num(s.rec.reference_rule.pp)}, SM {num(s.rec.reference_rule.sm)}</small></dd>}</div>
        <div>
          <dt>Acción al {fmtDate(AS_OF)}</dt>
          <dd style={{ color: s.action === 'order' ? '#c26a00' : undefined }}>{s.action ? ACTION_TXT[s.action] : '—'}{s.action === 'order' ? ` ${num(s.suggested)} ${s.unit}` : ''}</dd>
          {s.orderBy && <dd><small>Antes del {fmtDate(s.orderBy)}{s.value ? `, ${money(s.value)}` : ''}</small></dd>}
          {s.approval && <dd><small style={{ color: '#c26a00' }}>Requiere aprobación técnica</small></dd>}
        </div>
        <div><dt>Costo unitario</dt><dd>{s.cost != null ? money(s.cost) : '—'}</dd><dd><small>Catálogo, COP</small></dd></div>
        <div><dt>Proveedor</dt><dd>{s.supplier ? <button className="link" onClick={() => go({ page: 'proveedores', supplier: s.supplier })}>{s.supplier}</button> : '—'}</dd></div>
        <div><dt>Lead time</dt><dd>{s.lead != null ? `${num(s.lead)} d` : '—'}</dd><dd><small>{s.leadP90 != null ? `P90 ${num(s.leadP90)} d, ${s.leadSource === 'empirical' ? 'empírico' : 'nominal'}` : ''}</small></dd></div>
      </dl>
      {s.rec?.note && <p className="note-line">{s.rec.note}</p>}

      <div className="sec" style={{ paddingBottom: 6 }}>
        <h3 className="sec-title">Demanda y pronóstico <Info title="Demanda y pronóstico">Barras: demanda mensual observada (incluye la no atendida). Línea gris: stock al cierre. Línea verde: pronóstico usado por la política en el período de prueba, con datos anteriores a cada mes.</Info></h3>
        <DemandChart code={s.code} months={24} height={110} showLegend={false} />
      </div>

      {s.opps.length > 0 && (
        <div className="sec">
          <h3 className="sec-title">Oportunidades al cierre <Info title="Oportunidades">Calculadas por el backend con el estado real al cierre de nov 2026: exceso sobre S de P1, sin movimiento en 6 meses, OC innecesaria y riesgo de ruptura A/B. Impacto en COP (CALCULADO).</Info></h3>
          <div className="opp-list">
            {s.opps.map((o) => (
              <div key={o.id} className="opp">
                <div><b>{OPP_TXT[o.type]}</b> <span className="t-label">{o.recommended_action}</span></div>
                <span className="num">{o.impact_cop.value != null ? cop(o.impact_cop.value) : '—'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="sec">
        <h3 className="sec-title">Registros</h3>
        <dl className="kv-grid kv" style={{ margin: 0 }}>
          <div>
            <dt>OC abiertas</dt>
            <dd>{open.length ? open.map((o, i) => <span key={o.po_id}>{i ? ', ' : ''}<button className="link" onClick={() => go({ page: 'historial', wo: o.po_id })}>{o.po_id}</button></span>) : 'Ninguna'}</dd>
            {lastPo && <dd><small>Última recibida {fmtDate(lastPo.received_on)}, {num(lastPo.lead_time_days)} d</small></dd>}
          </div>
          <div>
            <dt>Planes pendientes</dt>
            <dd>{pending.length ? pending.map((p, i) => <span key={p.plan_id}>{i ? ', ' : ''}<button className="link" onClick={() => go({ page: 'historial', wo: p.plan_id })}>{p.plan_id}</button></span>) : 'Ninguno'}</dd>
          </div>
        </dl>
        <div className="chips" style={{ marginTop: 10 }}>
          {machine
            ? <button className="chip" style={{ background: 'var(--fill)' }} onClick={() => go({ page: 'maquina', machine: machine.id, plant: machine.plant, part: s.part })}>Equipo {machine.tag}, {machine.name.toLowerCase()}</button>
            : <span className="t-label">Material sin equipo asociado</span>}
        </div>
      </div>
    </aside>
  );
}
