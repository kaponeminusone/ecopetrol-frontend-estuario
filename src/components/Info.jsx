import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* Ayuda contextual (i): aparece al dejar el puntero encima ~0,4 s o al pulsar.
   Se pinta en <body> con posición fija para que ningún panel con scroll la recorte. */
export default function Info({ title, children, size = 15 }) {
  const btn = useRef();
  const pop = useRef();
  const timer = useRef();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: true });

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = 300;
    const left = Math.min(window.innerWidth - w - 12, Math.max(12, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 220 < window.innerHeight;
    setPos({ left, top: below ? r.bottom + 8 : r.top - 8, below });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) { setOpen(false); setPinned(false); } };
    const esc = (e) => e.key === 'Escape' && (setOpen(false), setPinned(false));
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  const enter = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(true), 400); };
  const leave = () => { clearTimeout(timer.current); if (!pinned) timer.current = setTimeout(() => setOpen(false), 150); };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`info-btn${open ? ' on' : ''}`}
        style={{ width: size + 5, height: size + 5 }}
        aria-label={title ? `Qué es: ${title}` : 'Más información'}
        aria-expanded={open}
        onMouseEnter={enter}
        onMouseLeave={leave}
        onClick={(e) => { e.stopPropagation(); setPinned((p) => !p || !open); setOpen(true); }}
      >
        <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
          <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="10" cy="6.2" r="1.1" fill="currentColor" />
        </svg>
      </button>
      {open && createPortal(
        <div
          ref={pop}
          className="info-pop"
          role="tooltip"
          style={{ left: pos.left, top: pos.top, transform: pos.below ? 'none' : 'translateY(-100%)' }}
          onMouseEnter={() => clearTimeout(timer.current)}
          onMouseLeave={leave}
        >
          {title && <b>{title}</b>}
          <div>{children}</div>
        </div>,
        document.body
      )}
    </>
  );
}
