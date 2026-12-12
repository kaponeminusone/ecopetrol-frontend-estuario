import { useEffect, useRef, useState } from 'react';
import './loading.css';

/* ==========================================================
   Pantalla de carga inicial: ojo del Cónclave Cromático.
   Se muestra una sola vez por sesión del navegador, mientras
   se cargan las secciones y se compilan los modelos 3D.
   Forzarla para una demo: añadir ?intro a la URL.
   ========================================================== */

const STORAGE_KEY = 'cc-intro-v1';
const MIN_VISIBLE_MS = 2200; // tiempo mínimo para que la animación se aprecie
const MAX_WAIT_MS = 12000;   // nunca bloquear la app más de esto
const EXIT_MS = 650;

export function shouldShowIntro() {
  try {
    if (new URLSearchParams(window.location.search).has('intro')) return true;
    return !sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return true;
  }
}

function markIntroShown() {
  try { sessionStorage.setItem(STORAGE_KEY, '1'); } catch { /* sin almacenamiento */ }
}

/* ---------------- Geometría del emblema ----------------
   Contorno vectorizado de la imagen original (274×255 px) y simetrizado
   respecto al eje x = 144,5. Se describe la mitad izquierda: desde la punta
   superior, por el borde exterior hasta la punta inferior izquierda y de
   vuelta por el borde interior hasta el vértice interno de la corona. */
const AXIS = 144.5;
const HALF = [
  [144.5, 29], [133.5, 57], [121.5, 80], [118.8, 82.5], [116.8, 68], [114.5, 60.5],
  [94.5, 95], [69, 135.5], [57, 131.5], [45.5, 125.5], [43.5, 127.5],
  [78.5, 173], [100, 194.5], [121, 209.5], [126, 211.5], [130.5, 207], [130.5, 205],
  [117, 195.5], [94.5, 174], [80.5, 157], [78.5, 153], [85.5, 136], [99.5, 114],
  [114, 97.5], [117.5, 97], [116, 108.5], [127.5, 98], [135.5, 86], [142.5, 69], [144.5, 66.5],
];
const mirror = ([x, y]) => [2 * AXIS - x, y];
const FRAME_POINTS = [...HALF, ...HALF.slice(1, -1).reverse().map(mirror)];
const FRAME_D = `M${FRAME_POINTS.map(([x, y]) => `${x} ${y}`).join(' L')}Z`;

const EYE = { cx: AXIS, cy: 152, top: 107.5, bottom: 195.5, half: 41 };
const EYE_D = `M${EYE.cx} ${EYE.top} L${EYE.cx + EYE.half} ${EYE.cy} L${EYE.cx} ${EYE.bottom} L${EYE.cx - EYE.half} ${EYE.cy}Z`;

// Pupila: lente vertical. Se anima entre contraída y dilatada.
const pupil = (w) => `M${AXIS} 118 Q${AXIS + w} 152.5 ${AXIS} 187 Q${AXIS - w} 152.5 ${AXIS} 118Z`;
const PUPIL_REST = pupil(22);
const PUPIL_NARROW = pupil(12);
const PUPIL_WIDE = pupil(30);

// Colores del ojo muestreados de la imagen, en sentido horario desde arriba
const STOPS = [
  [0, [182, 60, 134]],    // magenta
  [30, [251, 66, 63]],    // rojo
  [60, [254, 85, 60]],
  [90, [248, 112, 45]],   // naranja
  [120, [248, 165, 34]],  // ámbar
  [150, [212, 203, 54]],  // amarillo
  [178, [64, 186, 74]],   // verde
  [205, [0, 166, 221]],   // cian
  [240, [0, 141, 225]],
  [270, [0, 132, 222]],   // azul
  [300, [17, 169, 228]],
  [332, [172, 156, 189]], // lavanda
  [360, [182, 60, 134]],
];

function colorAt(deg) {
  for (let i = 1; i < STOPS.length; i++) {
    const [a1, c1] = STOPS[i];
    const [a0, c0] = STOPS[i - 1];
    if (deg <= a1) {
      const t = (deg - a0) / (a1 - a0);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(182,60,134)';
}

// Degradado cónico hecho con cuñas (SVG no tiene conic-gradient nativo)
const WEDGES = (() => {
  const n = 90;
  const r = 64;
  const pt = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${(EYE.cx + r * Math.sin(a)).toFixed(2)} ${(EYE.cy - r * Math.cos(a)).toFixed(2)}`;
  };
  return Array.from({ length: n }, (_, i) => {
    const a0 = (i * 360) / n;
    const a1 = ((i + 1) * 360) / n + 0.8; // solape para evitar costuras
    return { d: `M${EYE.cx} ${EYE.cy} L${pt(a0)} L${pt(a1)}Z`, fill: colorAt(a0 + 180 / n) };
  });
})();

const BAR_GRADIENT = `linear-gradient(90deg, ${[0, 60, 110, 150, 185, 230, 280, 332].map((d) => colorAt(d)).join(', ')})`;

export function ChromaticEye({ size = 200, animated = true, title = 'Cónclave Cromático' }) {
  return (
    <svg className="cc-eye" width={size} height={size} viewBox="36 22 217 226" role="img" aria-label={title}>
      <defs>
        <clipPath id="cc-eye-clip"><path d={EYE_D} /></clipPath>
        <filter id="cc-soft" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <filter id="cc-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <radialGradient id="cc-depth" cx="50%" cy="50%" r="55%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
        <linearGradient id="cc-frame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2c2c30" />
          <stop offset="48%" stopColor="#1d1d1f" />
          <stop offset="100%" stopColor="#3a3a3f" />
        </linearGradient>
        {/* Brillo que recorre el marco de izquierda a derecha */}
        <linearGradient id="cc-sheen" gradientUnits="userSpaceOnUse" x1="-60" y1="0" x2="0" y2="40">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="50%" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          {animated && (
            <animateTransform attributeName="gradientTransform" type="translate" values="0 0; 360 0; 360 0"
              keyTimes="0; 0.55; 1" dur="3.6s" repeatCount="indefinite" />
          )}
        </linearGradient>
        {/* Degradado cónico del ojo; gira lentamente (se reutiliza en el halo) */}
        <g id="cc-wedges">
          {WEDGES.map((w, i) => <path key={i} d={w.d} fill={w.fill} />)}
          {animated && (
            <animateTransform attributeName="transform" type="rotate"
              from={`0 ${EYE.cx} ${EYE.cy}`} to={`360 ${EYE.cx} ${EYE.cy}`} dur="9s" repeatCount="indefinite" />
          )}
        </g>
      </defs>

      {/* Halo: copia difuminada del ojo, cada zona brilla con su color */}
      <g filter="url(#cc-glow)" opacity="0.5">
        <g clipPath="url(#cc-eye-clip)"><use href="#cc-wedges" /></g>
        {animated && <animate attributeName="opacity" values="0.3;0.65;0.3" dur="3.2s" repeatCount="indefinite" />}
      </g>

      {/* Marco: versión negativa (oscura sobre fondo claro) */}
      <path d={FRAME_D} fill="url(#cc-frame)" />
      <path d={FRAME_D} fill="url(#cc-sheen)" style={{ mixBlendMode: 'screen' }} />

      {/* Rombo inferior: dos facetas */}
      <path d={`M${AXIS} 211.5 L${AXIS} 240.5 L134 223.5Z`} fill="#48484d" />
      <path d={`M${AXIS} 211.5 L155 223.5 L${AXIS} 240.5Z`} fill="#1d1d1f" />

      {/* Ojo cromático: único elemento con color */}
      <g clipPath="url(#cc-eye-clip)">
        <g filter="url(#cc-soft)"><use href="#cc-wedges" /></g>
        <path d={EYE_D} fill="url(#cc-depth)" />
      </g>

      {/* Pupila: hueco del fondo con canto oscuro (negativo del brillo original) */}
      <path d={PUPIL_REST} fill="var(--bg, #f5f5f7)">
        {animated && (
          <animate attributeName="d" dur="3.4s" repeatCount="indefinite" calcMode="spline"
            values={`${PUPIL_REST};${PUPIL_NARROW};${PUPIL_REST};${PUPIL_WIDE};${PUPIL_REST}`}
            keyTimes="0;0.2;0.45;0.7;1" keySplines="0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1" />
        )}
      </path>
      <path d={PUPIL_REST} fill="none" stroke="#1d1d1f" strokeWidth="2" strokeLinecap="round"
        pathLength="100" strokeDasharray="25 25" strokeDashoffset="25" opacity="0.85">
        {animated && (
          <animate attributeName="d" dur="3.4s" repeatCount="indefinite" calcMode="spline"
            values={`${PUPIL_REST};${PUPIL_NARROW};${PUPIL_REST};${PUPIL_WIDE};${PUPIL_REST}`}
            keyTimes="0;0.2;0.45;0.7;1" keySplines="0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1;0.4 0 0.2 1" />
        )}
      </path>
    </svg>
  );
}

/* ---------------- Progreso real de arranque ----------------
   Hitos medibles: tipografía, secciones (chunks diferidos), creación del
   contexto WebGL y compilación de shaders de los modelos (programas de
   WebGL estables durante varios fotogramas). */
const TASKS = [
  { id: 'fonts', weight: 0.1, label: 'Preparando la interfaz' },
  { id: 'modules', weight: 0.3, label: 'Cargando las secciones' },
  { id: 'canvas', weight: 0.15, label: 'Iniciando el motor 3D' },
  { id: 'models', weight: 0.45, label: 'Compilando los modelos de la planta' },
];
const SECTIONS = [
  () => import('../pages/Maquina'),
  () => import('../pages/Inventario'),
  () => import('../pages/Historial'),
  () => import('../pages/Dashboards'),
  () => import('../pages/Proveedores'),
];

function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export default function LoadingScreen({ gl, onDone }) {
  const [shown, setShown] = useState(0);         // progreso mostrado (suavizado)
  const [label, setLabel] = useState(TASKS[0].label);
  const [leaving, setLeaving] = useState(false);
  const progress = useRef({ fonts: 0, modules: 0, canvas: 0, models: 0 });
  const start = useRef(performance.now());
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const reduced = useRef(prefersReducedMotion()).current;

  // Tipografía y secciones
  useEffect(() => {
    let alive = true;
    const p = progress.current;
    (document.fonts?.ready ?? Promise.resolve()).then(() => { if (alive) p.fonts = 1; });
    let loaded = 0;
    SECTIONS.forEach((load) =>
      load().catch(() => null).then(() => { if (alive) p.modules = ++loaded / SECTIONS.length; })
    );
    return () => { alive = false; };
  }, []);

  // Motor 3D: contexto creado y shaders estables
  useEffect(() => {
    if (!gl) return;
    const p = progress.current;
    p.canvas = 1;
    let raf;
    let frames = 0;
    let stable = 0;
    let last = -1;
    const watch = () => {
      frames++;
      const n = gl.info?.programs?.length ?? 0;
      if (n > 0 && n === last) stable++; else stable = 0;
      last = n;
      p.models = Math.max(p.models, Math.min(0.95, frames / 60));
      if ((n > 0 && stable >= 20 && frames >= 30) || frames > 600) { p.models = 1; return; }
      raf = requestAnimationFrame(watch);
    };
    raf = requestAnimationFrame(watch);
    return () => cancelAnimationFrame(raf);
  }, [gl]);

  // Bucle de presentación: suaviza la barra, elige el mensaje y decide la salida
  useEffect(() => {
    let raf;
    let value = 0;
    let finishing = false;
    const tick = () => {
      const p = progress.current;
      const target = TASKS.reduce((s, t) => s + t.weight * p[t.id], 0);
      const elapsed = performance.now() - start.current;
      const timeCap = Math.min(1, elapsed / MIN_VISIBLE_MS); // no llegar al 100 % antes del mínimo
      const goal = elapsed > MAX_WAIT_MS ? 1 : Math.min(target, 0.25 + 0.75 * timeCap);
      const pending = TASKS.find((t) => p[t.id] < 1);
      value += (goal - value) * (pending ? 0.07 : 0.16); // con todo cargado, cerrar rápido
      if (goal - value < 0.004) value = goal;
      setShown(value);
      setLabel(value >= 1 ? 'Listo' : pending ? pending.label : 'Preparando la planta');
      if (value >= 1 && !finishing) {
        finishing = true;
        setTimeout(() => setLeaving(true), 280);
        setTimeout(() => { markIntroShown(); doneRef.current?.(); }, 280 + EXIT_MS);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const pct = Math.round(shown * 100);
  return (
    <div className={`cc-loader${leaving ? ' leaving' : ''}`} style={{ '--cc-exit': `${EXIT_MS}ms` }} aria-busy={!leaving}>
      <div className="cc-loader-inner">
        <div className="cc-emblem"><ChromaticEye size={196} animated={!reduced} /></div>
        <div className="cc-brand">Cónclave Cromático</div>
        <div className="cc-progress">
          <div className="cc-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Cargando">
            <i style={{ width: `${shown * 100}%`, backgroundImage: BAR_GRADIENT }} />
          </div>
          <div className="cc-status">
            <span key={label} className="cc-msg">{label}{shown < 1 ? '…' : ''}</span>
            <b className="num">{pct}%</b>
          </div>
        </div>
      </div>
    </div>
  );
}
