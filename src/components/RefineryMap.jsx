import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Maximize2 } from 'lucide-react';
import { REFINERY_UNITS, unitById } from '../data';
import './refinery.css';

/* Mapa de la Refinería de Cartagena (imitación ligera del mapa interactivo oficial).
   El PNG original pesa 2,7 MB; aquí se usa WebP de 79 KB (vista previa) y 195 KB
   (mapa completo), con una miniatura difuminada embebida mientras carga. */
const SRC = { small: '/refineria/mapa-960.webp', large: '/refineria/mapa-1920.webp' };
const LQIP = 'data:image/webp;base64,UklGRsIAAABXRUJQVlA4ILYAAADQBACdASogABUAPu1qrVEppaQiqAqpMB2JZAC3uAUqw94BmfycsMwH8Q7xWsi6gAD+jT29rBkbt5dt1fRQBH4Lnr73twwBiRvUrfoSRZbk4r74XY6pQ1yrVQDHCSrKch9ZW0myRDLhQT9yqJdItW4Sp5lEbYWBd6QedUBZTPMV/8ygIXaCBFO+PzqNxSDKXunsH+snbQHykfU+iqXMJOBspWrB7ZAQJBALOyOxKyZUWPVyxJcAAA==';
const ASPECT = 1668 / 2501;
const loaded = new Set();

/** Descarga la vista previa en segundo plano para que el selector abra al instante. */
export function prefetchRefineryMap() {
  const go = () => {
    if (loaded.has(SRC.small)) return;
    const img = new Image();
    img.onload = () => loaded.add(SRC.small);
    img.src = SRC.small;
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}

function MapImage({ src }) {
  const [ready, setReady] = useState(loaded.has(src));
  return (
    <img
      className={`rmap-img${ready ? ' ready' : ''}`}
      src={src}
      alt="Mapa de la Refinería de Cartagena"
      draggable={false}
      onLoad={() => { loaded.add(src); setReady(true); }}
    />
  );
}

/**
 * plants: [{ id, name, site, alert }]  · focus: id de planta resaltada (zoom)
 * selected: planta activa · onPick(id) · onHover(id|null) · units: mostrar todas las unidades
 */
export function RefineryMap({ plants, focus, selected, onPick, onHover, zoom = 1, units = false, large = false }) {
  const [hoverUnit, setHoverUnit] = useState(null);
  const fp = plants.find((p) => p.id === focus) ?? plants.find((p) => p.id === selected);
  const fu = fp ? unitById(fp.site) : null;
  const z = fu ? zoom : 1;
  const plantSites = new Set(plants.map((p) => p.site));
  return (
    <div className={`rmap${large ? ' large' : ''}`} style={{ aspectRatio: `${1 / ASPECT}`, backgroundImage: `url(${LQIP})` }}>
      <div className="rmap-layer" style={{ '--z': z, transform: `scale(${z})`, transformOrigin: fu ? `${fu.x}% ${fu.y}%` : '50% 50%' }}>
        <MapImage src={large ? SRC.large : SRC.small} />
        {units && REFINERY_UNITS.filter((u) => !plantSites.has(u.id)).map((u) => (
          <button
            key={u.id}
            className={`rmap-unit${hoverUnit === u.id ? ' on' : ''}`}
            style={{ left: `${u.x}%`, top: `${u.y}%` }}
            onMouseEnter={() => setHoverUnit(u.id)}
            onMouseLeave={() => setHoverUnit(null)}
            onFocus={() => setHoverUnit(u.id)}
            onBlur={() => setHoverUnit(null)}
            aria-label={u.name}
          >
            {hoverUnit === u.id && <span className="rmap-tip">{u.name}</span>}
          </button>
        ))}
        {plants.map((p) => {
          const u = unitById(p.site);
          if (!u) return null;
          const on = p.id === focus || (!focus && p.id === selected);
          return (
            <button
              key={p.id}
              className={`rmap-pin${on ? ' on' : ''}${p.id === selected ? ' sel' : ''}${u.x > 62 ? ' flip' : ''}`}
              style={{ left: `${u.x}%`, top: `${u.y}%` }}
              onClick={(e) => { e.stopPropagation(); onPick?.(p.id); }}
              onMouseEnter={() => onHover?.(p.id)}
              onMouseLeave={() => onHover?.(null)}
              title={`${p.name}: ${u.name}`}
            >
              <span className="rmap-dot">{p.alert ? <i /> : null}</span>
              <span className="rmap-label">{p.name}{large && <small>{u.name}</small>}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Mapa completo en pantalla: todas las unidades con su nombre, clic en una planta para seleccionarla. */
export function RefineryMapModal({ plants, selected, onPick, onClose }) {
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="rmap-modal" onClick={onClose}>
      <div className="rmap-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="rmap-modal-head">
          <div>
            <h3 className="t-title">Refinería de Cartagena</h3>
            <p className="t-label">Pasa el cursor por un punto para ver la unidad. Haz clic en una planta para seleccionarla.</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar (Esc)"><X size={18} /></button>
        </div>
        <RefineryMap plants={plants} selected={selected} focus={hover} onHover={setHover} onPick={(id) => { onPick(id); onClose(); }} units large />
        <div className="rmap-credit">Mapa: Refinería de Cartagena (mapa interactivo oficial), optimizado para esta vista.</div>
      </div>
    </div>,
    document.body
  );
}

export function ExpandMapButton({ onClick }) {
  return (
    <button className="rmap-expand" onClick={onClick} title="Ver mapa completo">
      <Maximize2 size={14} /> Mapa completo
    </button>
  );
}
