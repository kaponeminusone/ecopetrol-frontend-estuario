import { useEffect, useMemo, useState } from 'react';
import { Search, ArrowUpRight, Send } from 'lucide-react';
import { PLANS, ORDERS, findSpare, findMachine, DATA_END } from '../data';
import { money, num, fmtDate, fmtMonth, daysBetween, LabelChip } from '../components/ui';
import Info from '../components/Info';

/* Registro = dos flujos reales del Excel:
   - Planes (hoja Planes): mantenimiento programado y paradas de planta
   - Compras (hoja Compras): órdenes de compra con su lead time real
   Notas: locales del navegador (el Excel no trae comentarios ni responsables). */

const PLAN_STATE = { Pendiente: 'warn', Ejecutado: 'good', Cancelado: 'none' };
const PO_STATE = { Abierta: 'watch', Recibida: 'good' };

const RECORDS = [
  ...PLANS.map((p) => ({
    kind: 'plan', id: p.plan_id, open: p.status === 'Pendiente', date: p.executed_on ?? p.cancelled_on ?? p.scheduled_on, raw: p,
    title: `${p.plan_type}: ${num(p.planned_qty)} × ${findSpare(p.material_id)?.name ?? p.material_id}`,
    material: p.material_id, state: PLAN_STATE[p.status], status: p.status,
  })),
  ...ORDERS.map((o) => ({
    kind: 'po', id: o.po_id, open: o.status === 'Abierta', date: o.received_on ?? o.issued_on, raw: o,
    title: `${num(o.ordered_qty)} × ${findSpare(o.material_id)?.name ?? o.material_id} a ${o.supplier_id}`,
    material: o.material_id, state: PO_STATE[o.status], status: o.status,
  })),
].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
const ORDERS_BY_PLAN = ORDERS.reduce((acc, o) => (o.plan_id ? ((acc[o.plan_id] ??= []).push(o), acc) : acc), {});

const notesKey = 'rdop-notes-v1';
const loadNotes = () => { try { return JSON.parse(localStorage.getItem(notesKey) || '{}'); } catch { return {}; } };

export default function Historial({ go, focus }) {
  const [state, setState] = useState('open');
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(focus.wo ?? null);
  const [notes, setNotes] = useState(loadNotes);

  useEffect(() => {
    if (!focus.wo) return;
    setSel(focus.wo);
    const r = RECORDS.find((x) => x.id === focus.wo);
    if (r) { setState(r.open ? 'open' : 'closed'); setKind('all'); }
  }, [focus.wo]);

  const list = useMemo(() => {
    const n = q.toLowerCase();
    return RECORDS
      .filter((r) => (state === 'open' ? r.open : !r.open))
      .filter((r) => kind === 'all' || r.kind === kind)
      .filter((r) => !n || `${r.id} ${r.title} ${r.material} ${r.raw.supplier_id ?? ''} ${findSpare(r.material)?.equipmentId ?? ''}`.toLowerCase().includes(n));
  }, [state, kind, q]);

  const groups = useMemo(() => {
    const g = [];
    list.slice(0, 400).forEach((r) => {
      const b = r.date ? fmtMonth(r.date.slice(0, 7), true) : 'Sin fecha';
      if (!g.length || g[g.length - 1][0] !== b) g.push([b, []]);
      g[g.length - 1][1].push(r);
    });
    return g;
  }, [list]);

  const r = RECORDS.find((x) => x.id === sel) ?? list[0];
  const counts = { open: RECORDS.filter((x) => x.open).length, closed: RECORDS.filter((x) => !x.open).length };
  const addNote = (id, text) => {
    setNotes((all) => {
      const next = { ...all, [id]: [...(all[id] ?? []), { t: new Date().toISOString(), text }] };
      localStorage.setItem(notesKey, JSON.stringify(next));
      return next;
    });
  };

  return (
    <div className="log">
      <section className="log-list">
        <div className="page-title" style={{ paddingBottom: 12 }}>
          <h1 className="t-display">Registro</h1>
          <span className="t-sub" style={{ paddingBottom: 3 }}>{PLANS.length} planes y {ORDERS.length} órdenes de compra</span>
        </div>
        <div className="log-tools">
          <div className="seg">
            <button className={state === 'open' ? 'on' : ''} onClick={() => setState('open')}>Abiertos <span className="n">{counts.open}</span></button>
            <button className={state === 'closed' ? 'on' : ''} onClick={() => setState('closed')}>Cerrados <span className="n">{counts.closed}</span></button>
          </div>
          <div className="seg">
            {[['all', 'Todo'], ['plan', 'Planes'], ['po', 'Compras']].map(([k, l]) => (
              <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="search" style={{ maxWidth: 'none', marginBottom: 4 }}>
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por material, equipo, proveedor o número" />
        </div>
        <div className="log-scroll">
          {groups.map(([g, items]) => (
            <div key={g}>
              <div className="log-group">{g}</div>
              {items.map((o) => (
                <div key={o.id} className={`log-row${r?.id === o.id ? ' on' : ''}`} onClick={() => setSel(o.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(o.id)}>
                  <i className={`dot ${o.state}`} title={o.status} />
                  <div style={{ minWidth: 0 }}>
                    <div className="ttl">{o.title}</div>
                    <div className="meta">
                      <span className="kind">{o.kind === 'plan' ? 'Plan' : 'Compra'} {o.id}</span>
                      <span>{o.material}{findSpare(o.material)?.equipmentId ? `, ${findSpare(o.material).equipmentId}` : ''}</span>
                    </div>
                  </div>
                  <span className="when">{o.status}</span>
                </div>
              ))}
            </div>
          ))}
          {list.length > 400 && <div className="t-label" style={{ padding: 12 }}>Mostrando los 400 más recientes. Usa la búsqueda para acotar.</div>}
          {!list.length && <div className="t-sub" style={{ padding: 24 }}>No hay registros con estos filtros.</div>}
        </div>
      </section>

      {r ? <Detail key={r.id} r={r} go={go} setSel={setSel} notes={notes[r.id] ?? []} addNote={addNote} /> : <div className="log-detail" />}
    </div>
  );
}

function Steps({ items }) {
  return (
    <div className="steps" aria-label="Progreso">
      {items.map((s) => <div key={s.label} className={`step${s.done ? ' done' : ''}${s.now ? ' now' : ''}`}><i />{s.label}{s.date && <small>{fmtDate(s.date)}</small>}</div>)}
    </div>
  );
}

function Detail({ r, go, setSel, notes, addNote }) {
  const [text, setText] = useState('');
  const spare = findSpare(r.material);
  const machine = spare?.equipmentId ? findMachine(spare.equipmentId) : null;
  const x = r.raw;
  let steps, feed, kv;

  if (r.kind === 'plan') {
    const pos = ORDERS_BY_PLAN[x.plan_id] ?? [];
    const closed = x.status !== 'Pendiente';
    steps = [
      { label: 'Planificado', date: x.known_from, done: true },
      { label: 'Programado', date: x.scheduled_on, done: true },
      { label: closed && !pos.length ? 'Sin compra' : 'Compra', date: pos[0]?.issued_on, done: pos.length > 0 || closed, now: !closed && !pos.length },
      { label: x.status === 'Cancelado' ? 'Cancelado' : 'Ejecutado', date: x.executed_on ?? x.cancelled_on, done: closed, now: !closed && pos.length > 0 },
    ];
    feed = [
      { t: x.known_from, text: `Se conoce el plan (${x.plan_type.toLowerCase()}): ${num(x.planned_qty)} ${spare?.unit ?? ''} de ${x.material_id}.` },
      ...pos.map((o) => ({ t: o.issued_on, text: `Se emite ${o.po_id} a ${o.supplier_id} por ${num(o.ordered_qty)}${o.received_on ? `; recibida el ${fmtDate(o.received_on)}` : '; sigue abierta'}.`, po: o.po_id })),
      { t: x.scheduled_on, text: `Fecha programada.` },
      x.executed_on && { t: x.executed_on, text: 'Plan ejecutado.' },
      x.cancelled_on && { t: x.cancelled_on, text: 'Plan cancelado.' },
    ].filter(Boolean).sort((a, b) => a.t.localeCompare(b.t));
    kv = (
      <>
        <div><dt>Estado</dt><dd><span className="state"><i className={`dot ${r.state}`} />{x.status}</span></dd></div>
        <div><dt>Tipo</dt><dd>{x.plan_type}</dd></div>
        <div><dt>Cantidad planificada</dt><dd>{num(x.planned_qty)} {spare?.unit}</dd></div>
        <div><dt>OC vinculadas</dt><dd>{pos.length ? pos.map((o, i) => <span key={o.po_id}>{i ? ', ' : ''}<button className="link" onClick={() => setSel(o.po_id)}>{o.po_id}</button></span>) : 'Ninguna'}</dd></div>
        <div><dt>Anticipación</dt><dd>{num(daysBetween(x.known_from, x.scheduled_on))} días</dd><dd><small>Entre que se conoce y la fecha programada</small></dd></div>
      </>
    );
  } else {
    const delay = x.received_on && x.promised_on ? daysBetween(x.promised_on, x.received_on) : null;
    const priceVs = spare?.cost && x.unit_price_cop ? x.unit_price_cop / spare.cost - 1 : null;
    const pastPromise = !x.received_on && x.promised_on && x.promised_on < `${DATA_END}-31`;
    steps = [
      { label: 'Emitida', date: x.issued_on, done: true },
      { label: 'Prometida', date: x.promised_on, done: !!x.received_on, now: !x.received_on },
      { label: 'Recibida', date: x.received_on, done: !!x.received_on },
    ];
    feed = [
      { t: x.issued_on, text: `${x.origin === 'Reposición' ? 'Reposición' : 'Solicitud planificada'}: ${num(x.ordered_qty)} ${spare?.unit ?? ''} a ${x.supplier_id} por ${money(x.unit_price_cop)} c/u.` },
      x.promised_on && { t: x.promised_on, text: `Fecha prometida por el proveedor${pastPromise ? ' (vencida al corte de datos)' : ''}.` },
      x.received_on && { t: x.received_on, text: `Recibidas ${num(x.received_qty)} unidades tras ${num(x.lead_time_days)} días${delay != null ? (delay > 0 ? `, ${delay} días tarde` : delay < 0 ? `, ${-delay} días antes` : ', a tiempo') : ''}.` },
    ].filter(Boolean).sort((a, b) => a.t.localeCompare(b.t));
    kv = (
      <>
        <div><dt>Estado</dt><dd><span className="state"><i className={`dot ${r.state}`} />{x.status}</span></dd></div>
        <div><dt>Proveedor</dt><dd><button className="link" onClick={() => go({ page: 'proveedores', supplier: x.supplier_id })}>{x.supplier_id}</button></dd></div>
        <div><dt>Cantidad</dt><dd>{num(x.ordered_qty)} ordenadas</dd>{x.received_qty != null && <dd><small>{num(x.received_qty)} recibidas</small></dd>}</div>
        <div><dt>Precio unitario</dt><dd>{money(x.unit_price_cop)}</dd>{priceVs != null && <dd><small>{priceVs >= 0 ? '+' : ''}{num(priceVs * 100, 1)} % frente al costo de catálogo</small></dd>}</div>
        <div><dt>Lead time real</dt><dd>{x.lead_time_days != null ? `${num(x.lead_time_days)} días` : 'En tránsito'}</dd>{delay != null && <dd><small style={{ color: delay > 0 ? '#c26a00' : undefined }}>{delay > 0 ? `${delay} días de retraso` : 'A tiempo'}</small></dd>}</div>
        <div><dt>Origen</dt><dd>{x.origin}</dd>{x.plan_id && <dd><button className="link" style={{ fontSize: 12.5 }} onClick={() => setSel(x.plan_id)}>{x.plan_id}</button></dd>}</div>
        <div><dt>Período</dt><dd>{x.period === 'test' ? 'Prueba (dic 2025 – nov 2026)' : 'Entrenamiento'}</dd></div>
      </>
    );
  }

  const send = () => { if (text.trim()) { addNote(r.id, text.trim()); setText(''); } };

  return (
    <section className="log-detail">
      <div className="d-scroll">
        <div className="t-label">{r.kind === 'plan' ? 'Plan' : 'Orden de compra'} {r.id} <LabelChip label="OBSERVADO" /></div>
        <h2 className="d-title">{r.title}</h2>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {spare && <button className="btn ghost" onClick={() => go({ page: 'inventario', spare: spare.code })}>{spare.code}, {spare.name.toLowerCase()} <ArrowUpRight size={15} /></button>}
          {machine && <button className="btn ghost" onClick={() => go({ page: 'maquina', machine: machine.id, plant: machine.plant })}>{machine.tag}, {machine.name.toLowerCase()} <ArrowUpRight size={15} /></button>}
        </div>

        <Steps items={steps} />

        <div className="d-cols">
          <div>
            <h3 className="sec-title">Línea de tiempo <Info title="Línea de tiempo">Fechas tal como vienen en el Excel (hojas {r.kind === 'plan' ? 'Planes y Compras' : 'Compras'}). Las notas de abajo son locales: se guardan solo en este navegador.</Info></h3>
            <div className="feed">
              {feed.map((e, i) => (
                <div key={i} className="feed-item event">
                  <span className="av" style={{ background: 'var(--fill)', color: 'var(--ink-2)' }}>{fmtDate(e.t).split(' ')[0]}</span>
                  <div>
                    <div className="who"><b>{fmtDate(e.t)}</b></div>
                    <div className="txt">{e.text}{e.po && <> <button className="link" onClick={() => setSel(e.po)}>Ver</button></>}</div>
                  </div>
                </div>
              ))}
              {notes.map((n, i) => (
                <div key={`n${i}`} className="feed-item">
                  <span className="av" style={{ background: '#338ced' }}>Tú</span>
                  <div>
                    <div className="who"><b>Nota local</b><span>{fmtDate(n.t.slice(0, 10))}</span></div>
                    <div className="txt">{n.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <dl className="kv" style={{ margin: 0, display: 'grid', gap: 16, alignContent: 'start' }}>{kv}</dl>
        </div>
      </div>

      <div className="composer">
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Añade una nota local (solo en este navegador)" rows={1}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} />
        <button className="btn dark" onClick={send} disabled={!text.trim()} title="Guardar (Ctrl + Enter)"><Send size={15} /> Guardar</button>
      </div>
    </section>
  );
}
