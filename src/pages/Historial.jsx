import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, ArrowUpRight, Send } from 'lucide-react';
import { WORK_ORDERS, PEOPLE, findMachine, MACHINE_TYPES, SPARES, NOW } from '../data';
import { Avatar, ago, money, fmtDate } from '../components/ui';

const STAGES = ['Reportada', 'Diagnóstico', 'Repuestos', 'Ejecución', 'Verificada'];
const PRIO = { crítico: 'crit', alta: 'warn', media: 'watch' };
const PRIO_TXT = { crit: 'Crítica', warn: 'Alta', watch: 'Media', good: 'Baja' };

const prioOf = (w) => PRIO[w.labels.find((l) => PRIO[l])] ?? 'good';
function stageOf(w) {
  if (!w.open) return 5;
  if (w.kind === 'intervencion') return w.status === 'aprobada' ? 3 : 2;
  if (w.linked) return 2;
  return w.checklist.some((c) => c.done) ? 1 : 0;
}
function bucket(d, now) {
  const days = (now - d) / 86400000;
  if (days < 1) return 'Hoy';
  if (days < 7) return 'Esta semana';
  if (days < 31) return 'Este mes';
  return 'Anteriores';
}
const partName = (w) => {
  const m = findMachine(w.machine);
  return m ? MACHINE_TYPES[m.type].parts.find((p) => p.id === w.part)?.name : '';
};

export default function Historial({ go, focus, clock }) {
  const now = clock ?? NOW;
  const [orders, setOrders] = useState(() => WORK_ORDERS.map((w) => ({ ...w, timeline: [...w.timeline], checklist: w.checklist.map((c) => ({ ...c })) })));
  const [state, setState] = useState('open');
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(focus.wo ?? WORK_ORDERS[0].id);
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (!focus.wo) return;
    setSel(focus.wo);
    const w = WORK_ORDERS.find((x) => x.id === focus.wo);
    if (w) setState(w.open ? 'open' : 'closed');
  }, [focus.wo]);

  const list = useMemo(() => {
    const n = q.toLowerCase();
    return orders
      .filter((w) => (state === 'open' ? w.open : !w.open))
      .filter((w) => kind === 'all' || w.kind === kind)
      .filter((w) => !n || `${w.id} ${w.title} ${w.machine} ${w.labels.join(' ')}`.toLowerCase().includes(n))
      .sort((a, b) => (b.closed ?? b.created) - (a.closed ?? a.created));
  }, [orders, state, kind, q]);

  const groups = useMemo(() => {
    const g = [];
    list.forEach((w) => {
      const b = bucket(w.closed ?? w.created, now);
      if (!g.length || g[g.length - 1][0] !== b) g.push([b, []]);
      g[g.length - 1][1].push(w);
    });
    return g;
  }, [list, now]);

  const w = orders.find((x) => x.id === sel) ?? list[0];
  const update = (id, fn) => setOrders((os) => os.map((o) => (o.id === id ? fn({ ...o }) : o)));
  const log = (o, type, text) => [...o.timeline, { t: now, who: 'jp', type, text }];

  const addComment = () => {
    if (!comment.trim() || !w) return;
    update(w.id, (o) => ({ ...o, comments: o.comments + 1, timeline: log(o, 'comment', comment.trim()) }));
    setComment('');
  };
  const advance = () => update(w.id, (o) => {
    if (!o.open) return { ...o, open: true, closed: null, status: o.kind === 'intervencion' ? 'aprobada' : o.status, timeline: log(o, 'open', 'reabrió la orden') };
    if (o.kind === 'intervencion' && o.status === 'revision') return { ...o, status: 'aprobada', timeline: log(o, 'approve', 'aprobó la intervención') };
    return { ...o, open: false, closed: now, status: 'cerrada', timeline: log(o, 'close', o.kind === 'intervencion' ? 'cerró la intervención y la registró en el historial de la máquina' : 'marcó la incidencia como resuelta') };
  });
  const newOrder = () => {
    const id = Math.max(...orders.map((o) => o.id)) + 1;
    setOrders((os) => [{ id, kind: 'incidencia', open: true, title: 'Nueva incidencia', machine: 'BC-101', part: 'motor', labels: ['media'], author: 'jp', assignees: [], created: now, comments: 0, downtime: 0, cost: 0, timeline: [{ t: now, who: 'jp', type: 'open', text: 'Describe qué se observó, dónde y cuándo.' }], checklist: [] }, ...os]);
    setState('open');
    setSel(id);
  };

  const counts = { open: orders.filter((o) => o.open).length, closed: orders.filter((o) => !o.open).length };

  return (
    <div className="log">
      <section className="log-list">
        <div className="page-title" style={{ paddingBottom: 12 }}>
          <h1 className="t-display">Registro</h1>
          <div className="end"><button className="btn green" onClick={newOrder}><Plus size={16} /> Nueva incidencia</button></div>
        </div>
        <div className="log-tools">
          <div className="seg">
            <button className={state === 'open' ? 'on' : ''} onClick={() => setState('open')}>En curso <span className="n">{counts.open}</span></button>
            <button className={state === 'closed' ? 'on' : ''} onClick={() => setState('closed')}>Cerradas <span className="n">{counts.closed}</span></button>
          </div>
          <div className="seg">
            {[['all', 'Todo'], ['incidencia', 'Incidencias'], ['intervencion', 'Intervenciones']].map(([k, l]) => (
              <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="search" style={{ maxWidth: 'none', marginBottom: 4 }}>
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por máquina, número o texto" />
        </div>
        <div className="log-scroll">
          {groups.map(([g, items]) => (
            <div key={g}>
              <div className="log-group">{g}</div>
              {items.map((o) => (
                <div key={o.id} className={`log-row${w?.id === o.id ? ' on' : ''}`} onClick={() => setSel(o.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(o.id)}>
                  <i className={`dot ${prioOf(o)}`} title={`Prioridad ${PRIO_TXT[prioOf(o)].toLowerCase()}`} />
                  <div style={{ minWidth: 0 }}>
                    <div className="ttl">{o.title}</div>
                    <div className="meta">
                      <span className="kind">{o.kind === 'incidencia' ? 'Incidencia' : 'Intervención'} {o.id}</span>
                      <span>{o.machine}, {partName(o)?.toLowerCase()}</span>
                    </div>
                  </div>
                  <span className="when">{ago(o.closed ?? o.created, now)}</span>
                </div>
              ))}
            </div>
          ))}
          {!list.length && <div className="t-sub" style={{ padding: 24 }}>No hay órdenes con estos filtros.</div>}
        </div>
      </section>

      {w ? <Detail w={w} orders={orders} now={now} go={go} setSel={setSel} advance={advance} update={update} comment={comment} setComment={setComment} addComment={addComment} /> : <div className="log-detail" />}
    </div>
  );
}

function Detail({ w, orders, now, go, setSel, advance, update, comment, setComment, addComment }) {
  const m = findMachine(w.machine);
  const stage = stageOf(w);
  const prio = prioOf(w);
  const relatedId = w.fixes ?? w.linked;
  const related = orders.find((o) => o.id === relatedId);
  const done = w.checklist.filter((c) => c.done).length;
  const action = !w.open ? 'Reabrir' : w.kind === 'intervencion' ? (w.status === 'revision' ? 'Aprobar intervención' : 'Cerrar y registrar') : 'Marcar como resuelta';
  const tags = w.labels.filter((l) => !PRIO[l]);

  return (
    <section className="log-detail">
      <div className="d-scroll">
        <div className="t-label">{w.kind === 'incidencia' ? 'Incidencia' : 'Intervención'} {w.id}, abierta {ago(w.created, now)} por {PEOPLE[w.author].name}</div>
        <h2 className="d-title">{w.title}</h2>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className={`btn ${w.open ? 'green' : ''}`} onClick={advance}>{action}</button>
          {m && <button className="btn ghost" onClick={() => go({ page: 'maquina', machine: m.id, plant: m.plant, part: w.part })}>{m.tag}, {partName(w)?.toLowerCase()} <ArrowUpRight size={15} /></button>}
        </div>

        <div className="steps" aria-label="Progreso">
          {STAGES.map((s, i) => (
            <div key={s} className={`step${i < stage ? ' done' : ''}${i === stage ? ' now' : ''}`}><i />{s}</div>
          ))}
        </div>

        <div className="d-cols">
          <div>
            <h3 className="sec-title">Actividad</h3>
            <div className="feed">
              {w.timeline.map((e, i) => {
                const p = PEOPLE[e.who];
                const isNote = e.type === 'open' || e.type === 'comment';
                return (
                  <div key={i} className={`feed-item${isNote ? '' : ' event'}`}>
                    <span className="av" style={{ background: p.color }}>{p.initials}</span>
                    <div>
                      <div className="who"><b>{p.name}</b><span>{ago(e.t, now)}</span></div>
                      <div className="txt">{e.text}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            {w.checklist.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <h3 className="sec-title">Tareas <span className="end">{done} de {w.checklist.length}</span></h3>
                <div className="checks">
                  {w.checklist.map((c, i) => (
                    <label key={i} className={`check${c.done ? ' done' : ''}`}>
                      <input type="checkbox" className="cb" checked={c.done} onChange={() => update(w.id, (o) => ({ ...o, checklist: o.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }))} />
                      <span>{c.t}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <dl className="kv" style={{ margin: 0, display: 'grid', gap: 16, alignContent: 'start' }}>
            <div><dt>Prioridad</dt><dd><span className="state"><i className={`dot ${prio}`} />{PRIO_TXT[prio]}</span></dd></div>
            {related && (
              <div>
                <dt>{w.fixes ? 'Origen' : 'Solución'}</dt>
                <dd><button className="link" onClick={() => setSel(related.id)}>{related.kind === 'incidencia' ? 'Incidencia' : 'Intervención'} {related.id}</button></dd>
                <dd><small>{related.title}</small></dd>
              </div>
            )}
            <div>
              <dt>Responsables</dt>
              {w.assignees.length
                ? w.assignees.map((a) => <dd key={a} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}><Avatar person={PEOPLE[a]} />{PEOPLE[a].name}</dd>)
                : <dd><small>Sin asignar</small></dd>}
            </div>
            {w.materials?.length > 0 && (
              <div>
                <dt>Materiales</dt>
                {w.materials.map((code) => (
                  <dd key={code} style={{ marginBottom: 4 }}>
                    <button className="link" onClick={() => go({ page: 'inventario', spare: code })}>{code}</button>
                    <div><small>{SPARES.find((s) => s.code === code)?.name}</small></div>
                  </dd>
                ))}
              </div>
            )}
            <div><dt>Parada</dt><dd>{w.downtime ? `${w.downtime} h` : 'Sin parada'}</dd></div>
            <div><dt>Coste</dt><dd>{w.cost ? money(w.cost) : 'Pendiente'}</dd></div>
            {w.closed && <div><dt>Cerrada</dt><dd>{fmtDate(w.closed)}</dd></div>}
            {tags.length > 0 && <div><dt>Etiquetas</dt><dd style={{ fontWeight: 450 }}>{tags.join(', ')}</dd></div>}
          </dl>
        </div>
      </div>

      <div className="composer">
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Añade una nota, una medición o el resultado de una prueba" rows={1}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addComment(); }} />
        <button className="btn dark" onClick={addComment} disabled={!comment.trim()} title="Enviar (Ctrl + Enter)"><Send size={15} /> Enviar</button>
      </div>
    </section>
  );
}
