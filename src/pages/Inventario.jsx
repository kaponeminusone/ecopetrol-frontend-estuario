import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ShoppingCart, Lock, Download, ArrowUp, ArrowDown, X, ChevronDown, ChevronUp } from 'lucide-react';
import { AreaChart, Area, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { SPARES, MACHINE_TYPES, ALL_MACHINES, WORK_ORDERS, NOW, supplierId } from '../data';
import { MachineView } from '../three/Models';
import { money, fmtDate } from '../components/ui';

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const partName = (s) => MACHINE_TYPES[s.type].parts.find((p) => p.id === s.part)?.name ?? s.part;
const daysTo = (d) => (d ? Math.round((d - NOW) / 86400000) : null);
const SHORT = { pump: 'Bomba', tank: 'Recipiente', shell: 'Carcasa y tubos', plate: 'Placas', cabinet: 'Armario' };
const alertMachines = new Set(ALL_MACHINES.filter((m) => m.health < 70 || m.downSince).map((m) => m.id));

const SMART = [
  { id: 'critico', label: 'Bajo mínimo', test: (s) => s.qty < s.min },
  { id: 'caduca', label: 'Caduca en 90 días', test: (s) => s.expiry && daysTo(s.expiry) < 90 },
  { id: 'alerta', label: 'Para máquinas en alerta', test: (s) => s.compatibles.some((id) => alertMachines.has(id)) },
  { id: 'sinAlt', label: 'Proveedor único', test: (s) => !s.altSupplier },
  { id: 'lento', label: 'Reposición lenta', test: (s) => s.lead > 14 },
];

const COLS = [
  { id: 'code', label: 'Código', get: (s) => s.code },
  { id: 'name', label: 'Repuesto', get: (s) => s.name },
  { id: 'type', label: 'Maquinaria', get: (s) => SHORT[s.type] },
  { id: 'supplier', label: 'Proveedor', get: (s) => s.supplier },
  { id: 'qty', label: 'Cantidad', get: (s) => s.qty / Math.max(1, s.min), right: true },
  { id: 'expiry', label: 'Caducidad', get: (s) => (s.expiry ? s.expiry.getTime() : Infinity) },
  { id: 'location', label: 'Ubicación', get: (s) => s.location },
];

export default function Inventario({ go, focus }) {
  const [q, setQ] = useState('');
  const [smart, setSmart] = useState(new Set());
  const [type, setType] = useState('');
  const [sort, setSort] = useState({ col: 'qty', dir: 1 });
  const [checked, setChecked] = useState(new Set());
  const [active, setActive] = useState(focus.spare ?? null);
  const [toast, setToast] = useState(null);
  const [dockMin, setDockMin] = useState(false);
  const searchRef = useRef();

  useEffect(() => { if (focus.spare) setActive(focus.spare); }, [focus.spare]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'f' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !e.ctrlKey) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 2400); return () => clearTimeout(t); } }, [toast]);

  const rows = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const list = SPARES.filter((s) => {
      const hay = norm([s.code, s.name, s.supplier, s.altSupplier, s.location, partName(s), MACHINE_TYPES[s.type].label, ...s.compatibles].join(' '));
      if (!tokens.every((t) => hay.includes(t))) return false;
      if (type && s.type !== type) return false;
      for (const id of smart) if (!SMART.find((f) => f.id === id).test(s)) return false;
      return true;
    });
    const col = COLS.find((c) => c.id === sort.col);
    return [...list].sort((a, b) => {
      const va = col.get(a), vb = col.get(b);
      return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
    });
  }, [q, smart, type, sort]);

  const toggle = (set, setter, v) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); };
  const allChecked = rows.length > 0 && rows.every((r) => checked.has(r.code));
  const sel = SPARES.filter((s) => checked.has(s.code));
  const toOrder = sel.filter((s) => s.qty < s.min);
  const orderValue = toOrder.reduce((a, s) => a + (s.min * 2 - s.qty) * s.cost, 0);
  const current = SPARES.find((s) => s.code === active) ?? rows[0];

  const exportCsv = () => {
    const list = sel.length ? sel : rows;
    const head = 'Codigo;Repuesto;Maquinaria;Proveedor;Cantidad;Minimo;Caducidad;Ubicacion\n';
    const body = list.map((s) => [s.code, s.name, MACHINE_TYPES[s.type].label, s.supplier, s.qty, s.min, s.expiry ? s.expiry.toISOString().slice(0, 10) : '', s.location].join(';')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + head + body], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'inventario.csv' }).click();
    URL.revokeObjectURL(url);
    setToast(`Exportadas ${list.length} referencias`);
  };

  return (
    <div className="inv">
      <div className="page-title">
        <h1 className="t-display">Inventario</h1>
        <span className="t-sub" style={{ paddingBottom: 3 }}>
          {SPARES.length} referencias, {SPARES.filter((s) => s.qty < s.min).length} bajo mínimo, {money(SPARES.reduce((a, s) => a + s.qty * s.cost, 0))} en bodega
        </span>
        <div className="sel-bar">
          <button className="btn" onClick={exportCsv} title="Exporta la vista filtrada"><Download size={15} /> Exportar CSV</button>
        </div>
      </div>

      <div className="inv-tools">
        <div className="search">
          <Search size={16} />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, repuesto, proveedor o máquina, por ejemplo BC-101 rodamiento" />
          {q ? <button className="clear icon-btn" style={{ width: 26, height: 26, right: 8 }} onClick={() => setQ('')} aria-label="Limpiar"><X size={14} /></button> : <span className="kbd">F</span>}
        </div>
        <div className="chips">
          {SMART.map((f) => (
            <button key={f.id} className={`chip${smart.has(f.id) ? ' on' : ''}`} onClick={() => toggle(smart, setSmart, f.id)}>
              {f.label} <span className="n">{SPARES.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        <select className="select-mini" value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de maquinaria" style={{ marginLeft: 'auto' }}>
          <option value="">Toda la maquinaria</option>
          {Object.entries(MACHINE_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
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
                const dd = daysTo(s.expiry);
                const low = s.qty < s.min;
                return (
                  <tr key={s.code} className={`${current?.code === s.code ? 'on' : ''}${checked.has(s.code) ? ' checked' : ''}`} onClick={() => setActive(s.code)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="cb" checked={checked.has(s.code)} onChange={() => toggle(checked, setChecked, s.code)} aria-label={`Seleccionar ${s.code}`} /></td>
                    <td style={{ color: 'var(--ink-2)' }}>{s.code}</td>
                    <td style={{ fontWeight: 560 }}>{s.name}</td>
                    <td style={{ color: 'var(--ink-2)' }}>{SHORT[s.type]}, {partName(s).toLowerCase()}</td>
                    <td style={{ color: 'var(--ink-2)' }}>{s.supplier}</td>
                    <td className="r">
                      <span className="qty">
                        <span style={{ fontWeight: 600, color: s.qty === 0 ? 'var(--crit)' : low ? '#c26a00' : 'var(--ink)' }}>{s.qty}</span>
                        <span style={{ color: 'var(--ink-3)' }}>de {s.min}</span>
                        <span className="meter"><i style={{ width: `${Math.min(100, (s.qty / Math.max(1, s.min * 2)) * 100)}%`, background: s.qty === 0 ? 'var(--crit)' : low ? 'var(--warn)' : 'var(--good)' }} /></span>
                      </span>
                    </td>
                    <td style={{ color: dd != null && dd < 90 ? (dd < 0 ? 'var(--crit)' : '#c26a00') : 'var(--ink-2)' }}>
                      {s.expiry ? (dd < 0 ? 'Caducado' : fmtDate(s.expiry)) : <span style={{ color: 'var(--ink-3)' }} title="No caduca">—</span>}
                    </td>
                    <td style={{ color: 'var(--ink-2)' }}>{s.location}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <div className="t-sub" style={{ padding: 40, textAlign: 'center' }}>Ningún repuesto coincide. Quita algún filtro o cambia la búsqueda.</div>}
        </div>
        {sel.length > 0 && (
          <SelectionDock
            sel={sel}
            min={dockMin}
            setMin={setDockMin}
            onRemove={(code) => toggle(checked, setChecked, code)}
            onClear={() => setChecked(new Set())}
            onOrder={() => setToast(`Pedido creado: ${toOrder.length} referencias por ${money(orderValue)}`)}
            onReserve={() => setToast(`${sel.length} referencias reservadas`)}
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
  const units = sel.reduce((a, s) => a + s.qty, 0);
  const value = sel.reduce((a, s) => a + s.qty * s.cost, 0);
  return (
    <div className="dock" role="region" aria-label="Selección">
      <div className="dock-head" onClick={() => setMin(!min)}>
        <b>{sel.length} {sel.length === 1 ? 'seleccionada' : 'seleccionadas'}</b>
        <span>{money(value)} en bodega</span>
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
                  <small>{s.code}, {s.location}</small>
                </div>
                <div className="q"><b style={{ color: s.qty < s.min ? '#c26a00' : undefined }}>{s.qty}</b> de {s.min}</div>
                <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => onRemove(s.code)} title="Quitar de la selección"><X size={14} /></button>
              </div>
            ))}
          </div>
          <div className="dock-sum"><span>{units} unidades</span><span>Faltantes: <b>{toOrder.length}</b>{toOrder.length ? <> por <b>{money(orderValue)}</b></> : null}</span></div>
          <div className="dock-actions">
            <button className="btn green" disabled={!toOrder.length} onClick={onOrder}><ShoppingCart size={15} /> Pedir faltantes</button>
            <button className="btn" onClick={onReserve}><Lock size={15} /> Reservar</button>
            <button className="btn" onClick={onExport} title="Exportar la selección"><Download size={15} /></button>
          </div>
        </>
      )}
    </div>
  );
}

function Preview({ s, go }) {
  const avg = s.consumption.reduce((a, b) => a + b, 0) / 12;
  const coverage = avg ? s.qty / avg : Infinity;
  const machines = ALL_MACHINES.filter((m) => s.compatibles.includes(m.id));
  const wos = WORK_ORDERS.filter((w) => w.materials?.includes(s.code));
  const months = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const data = [...s.consumption.map((v, i) => ({ m: months[i], real: v })), ...s.forecast.map((v, i) => ({ m: months[i], prev: v }))];
  data[11].prev = data[11].real;
  return (
    <aside className="preview">
      <div className="view-box">
        <MachineView key={s.code} className="view" type={s.type} id={s.code} explode={0.7} selected={s.part} spin={0.25} liveShadow={false} margin={1.04} />
      </div>
      <div className="t-label" style={{ marginTop: 4 }}>{s.code}, {MACHINE_TYPES[s.type].label.toLowerCase()}, {partName(s).toLowerCase()}</div>
      <h2 className="t-title" style={{ margin: '4px 0 14px' }}>{s.name}</h2>
      <dl className="kv-grid kv" style={{ margin: 0 }}>
        <div><dt>Proveedor</dt><dd><button className="link" onClick={() => go({ page: 'proveedores', supplier: supplierId(s.supplier) })}>{s.supplier}</button></dd></div>
        <div><dt>Alternativo</dt><dd>{s.altSupplier ? <button className="link" onClick={() => go({ page: 'proveedores', supplier: supplierId(s.altSupplier) })}>{s.altSupplier}</button> : <span style={{ color: '#c26a00' }}>Ninguno</span>}</dd></div>
        <div><dt>Coste unitario</dt><dd>{money(s.cost)}</dd></div>
        <div><dt>Reposición</dt><dd>{s.lead} días</dd></div>
        <div><dt>Ubicación</dt><dd>{s.location}</dd></div>
        <div><dt>Cobertura</dt><dd style={{ color: coverage < 1 ? '#c26a00' : undefined }}>{Number.isFinite(coverage) ? `${coverage.toFixed(1).replace('.', ',')} meses` : '—'}</dd></div>
      </dl>
      <div className="sec" style={{ paddingBottom: 6 }}>
        <h3 className="sec-title">Consumo y previsión</h3>
        <div style={{ height: 76 }}>
          <ResponsiveContainer>
            <AreaChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="m" tick={{ fill: '#a1a1a6', fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
              <Tooltip contentStyle={{ background: '#fff', border: 0, borderRadius: 12, boxShadow: '0 12px 40px rgba(0,0,0,.14)', fontSize: 12 }} formatter={(v, n) => [v, n === 'real' ? 'Consumo' : 'Previsión']} />
              <Area dataKey="real" stroke="#1d1d1f" strokeWidth={1.8} fill="#1d1d1f" fillOpacity={0.05} dot={false} isAnimationActive={false} />
              <Area dataKey="prev" stroke="#2fb05a" strokeWidth={2} strokeDasharray="4 3" fill="#2fb05a" fillOpacity={0.08} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="sec">
        <h3 className="sec-title">Se usa en</h3>
        <div className="chips">
          {machines.map((m) => <button key={m.id} className="chip" style={{ background: 'var(--fill)' }} onClick={() => go({ page: 'maquina', machine: m.id, plant: m.plant, part: s.part })}>{m.tag}</button>)}
        </div>
        {wos.length > 0 && (
          <div style={{ marginTop: 12, fontSize: 13, display: 'grid', gap: 6 }}>
            {wos.map((w) => <div key={w.id}><button className="link" onClick={() => go({ page: 'historial', wo: w.id })}>Orden {w.id}</button> <span className="t-sub">{w.title}</span></div>)}
          </div>
        )}
      </div>
    </aside>
  );
}
