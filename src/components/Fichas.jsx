import { createContext, useContext, useEffect, useRef } from 'react';
import { ChevronRight, BookOpen } from 'lucide-react';

/* Fichas explicativas: textos largos que no caben en un (i). Se abren en la misma página,
   en una columna lateral tipo acordeón (una abierta a la vez), y se enlazan desde cualquier
   indicador con <FichaLink id="…">. Abrir otra cierra la anterior. */

export const FichaCtx = createContext({ open: null, setOpen: () => {} });

export function FichaLink({ id, children }) {
  const { setOpen } = useContext(FichaCtx);
  return (
    <button type="button" className="ficha-link" onClick={(e) => { e.stopPropagation(); setOpen(id); }}>
      {children}
    </button>
  );
}

export function FichaColumn({ fichas, ids }) {
  const { open, setOpen } = useContext(FichaCtx);
  const refs = useRef({});
  useEffect(() => {
    if (open) refs.current[open]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);
  return (
    <aside className="fichas" aria-label="Fichas explicativas">
      <div className="fichas-h"><BookOpen size={14} /> Fichas explicativas</div>
      {ids.filter((id) => fichas[id]).map((id) => {
        const f = fichas[id];
        const on = open === id;
        return (
          <div key={id} ref={(el) => { refs.current[id] = el; }} className={`ficha${on ? ' on' : ''}`}>
            <button className="ficha-t" aria-expanded={on} onClick={() => setOpen(on ? null : id)}>
              <ChevronRight size={14} className="chev" />
              <span>{f.title}</span>
            </button>
            {on && <div className="ficha-b">{f.body}</div>}
          </div>
        );
      })}
    </aside>
  );
}

/* Notas del modelo: plegables para quien quiera el detalle técnico */
export function Note({ title, children, defaultOpen = false }) {
  return (
    <details className="note" open={defaultOpen}>
      <summary><ChevronRight size={14} className="chev" />{title}</summary>
      <div className="note-b">{children}</div>
    </details>
  );
}

export function Formula({ children }) {
  return <code className="formula">{children}</code>;
}
