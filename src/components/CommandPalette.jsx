import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Factory, Cog, Package, ClipboardList, LayoutDashboard, Wrench, CornerDownLeft, ArrowUp, ArrowDown, Truck } from 'lucide-react';
import { ALL_MACHINES, SPARES, PLANS, ORDERS, PLANTS, SUPPLIERS_INFO, findSpare } from '../data';
import { num } from './ui';
import { State } from './ui';

const PAGES = [
  { page: 'planta', label: 'Vista de planta', icon: Factory, key: '1' },
  { page: 'maquina', label: 'Ficha de máquina', icon: Cog, key: '2' },
  { page: 'inventario', label: 'Inventario de repuestos', icon: Package, key: '3' },
  { page: 'historial', label: 'Registro: planes y compras', icon: ClipboardList, key: '4' },
  { page: 'dashboards', label: 'Dashboards', icon: LayoutDashboard, key: '5' },
  { page: 'proveedores', label: 'Proveedores', icon: Truck, key: '6' },
];

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default function CommandPalette({ onClose, onGo }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef();
  const listRef = useRef();

  useEffect(() => inputRef.current?.focus(), []);

  const groups = useMemo(() => {
    const n = norm(q.trim());
    const match = (...fields) => !n || fields.some((f) => norm(String(f)).includes(n));
    const pages = PAGES.filter((p) => match(p.label, p.page)).map((p) => ({ kind: 'page', ...p }));
    const machines = ALL_MACHINES.filter((m) => match(m.tag, m.name, m.area, m.material?.code, m.material?.name)).slice(0, n ? 8 : 5).map((m) => ({ kind: 'machine', m }));
    const spares = n ? SPARES.filter((s) => match(s.code, s.name, s.supplier, s.family)).slice(0, 6).map((s) => ({ kind: 'spare', s })) : [];
    const suppliers = n ? SUPPLIERS_INFO.filter((s) => match(s.id, ...s.families)).slice(0, 5).map((s) => ({ kind: 'supplier', s })) : [];
    const recs = n ? [
      ...PLANS.filter((p) => match(p.plan_id, p.material_id, p.plan_type)).map((p) => ({ kind: 'wo', id: p.plan_id, title: `${p.plan_type}, ${p.status.toLowerCase()}`, sub: p.material_id })),
      ...ORDERS.filter((o) => match(o.po_id)).map((o) => ({ kind: 'wo', id: o.po_id, title: `${num(o.ordered_qty)} × ${findSpare(o.material_id)?.name ?? o.material_id}`, sub: `${o.supplier_id}, ${o.status.toLowerCase()}` })),
    ].slice(0, 6) : [];
    return [
      ['Ir a', pages],
      ['Máquinas', machines],
      ['Repuestos', spares],
      ['Proveedores', suppliers],
      ['Planes y compras', recs],
    ].filter(([, items]) => items.length);
  }, [q]);

  const flat = groups.flatMap(([, items]) => items);
  useEffect(() => setIdx(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('.res.on')?.scrollIntoView({ block: 'nearest' });
  }, [idx]);

  const run = (item) => {
    if (!item) return;
    if (item.kind === 'page') onGo({ page: item.page });
    if (item.kind === 'machine') onGo({ page: 'maquina', machine: item.m.id, plant: item.m.plant });
    if (item.kind === 'spare') onGo({ page: 'inventario', spare: item.s.code });
    if (item.kind === 'wo') onGo({ page: 'historial', wo: item.id });
    if (item.kind === 'supplier') onGo({ page: 'proveedores', supplier: item.s.id });
    onClose();
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(flat.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); run(flat[idx]); }
    if (e.key === 'Escape') onClose();
  };

  let k = -1;
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Búsqueda rápida">
        <div className="p-in">
          <Search size={18} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Buscar equipo, material, proveedor, plan, OC o sección…" />
        </div>
        <div className="results" ref={listRef}>
          {flat.length === 0 && <div className="empty">Sin resultados para «{q}»</div>}
          {groups.map(([title, items]) => (
            <div key={title}>
              <div className="group">{title}</div>
              {items.map((it) => {
                k++;
                const i = k;
                const on = i === idx;
                const common = { className: `res${on ? ' on' : ''}`, onMouseEnter: () => setIdx(i), onClick: () => run(it) };
                if (it.kind === 'page') {
                  const Icon = it.icon;
                  return (
                    <button key={it.page} {...common}>
                      <Icon size={16} /> {it.label} <span className="r-sub"><span className="kbd">{it.key}</span></span>
                    </button>
                  );
                }
                if (it.kind === 'machine')
                  return (
                    <button key={it.m.id} {...common}>
                      <Cog size={16} />
                      <span style={{ color: 'var(--ink-2)', fontWeight: 560 }}>{it.m.tag}</span> {it.m.name}
                      <span className="r-sub row">
                        {PLANTS.find((p) => p.id === it.m.plant).name}
                        <State machine={it.m} />
                      </span>
                    </button>
                  );
                if (it.kind === 'spare')
                  return (
                    <button key={it.s.code} {...common}>
                      <Package size={16} />
                      <span style={{ color: 'var(--ink-2)', fontWeight: 560 }}>{it.s.code}</span> {it.s.name}
                      <span className="r-sub">{it.s.qty != null ? `Stock ${num(it.s.qty)}` : 'Sin historia'}</span>
                    </button>
                  );
                if (it.kind === 'supplier')
                  return (
                    <button key={it.s.id} {...common}>
                      <Truck size={16} /> {it.s.name}
                      <span className="r-sub">{it.s.families.join(', ')}{it.s.score != null ? `, puntuación ${num(it.s.score)}` : ''}</span>
                    </button>
                  );
                return (
                  <button key={it.id} {...common}>
                    <Wrench size={16} />
                    <span style={{ color: 'var(--ink-2)' }}>{it.id}</span> {it.title}
                    <span className="r-sub">{it.sub}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="p-foot">
          <span><ArrowUp size={12} /><ArrowDown size={12} /> navegar</span>
          <span><CornerDownLeft size={12} /> abrir</span>
          <span><span className="kbd">Esc</span> cerrar</span>
        </div>
      </div>
    </div>
  );
}
