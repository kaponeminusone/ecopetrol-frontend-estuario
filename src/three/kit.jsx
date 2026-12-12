/* Piezas básicas de los modelos procedurales: material con estado (riesgo, selección, máscara),
   <Part> (despiece, etiqueta y clic) y primitivas. Las usan Models.jsx y ActModels.jsx. */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';

export const PALETTE = {
  body: '#e3e6ea',
  dark: '#43474e',
  bright: '#f7f8f9',
  crit: '#ff5147',
  warn: '#ffa524',
  select: '#2fb05a',
};

export const PartCtx = createContext({ id: null, state: 'ok', selected: false, hovered: false });
export const ExplodeCtx = createContext(0);
// Modo máscara (renders del cajón): la pieza indicada en blanco, el resto en negro, sin luz
export const MaskCtx = createContext(null);

export function M({ v = 'body', metal = 0.35, rough = 0.42, color: fixed, side }) {
  const { id, state, selected, hovered } = useContext(PartCtx);
  const mask = useContext(MaskCtx);
  const ref = useRef();
  let color = fixed ?? PALETTE[v];
  if (v !== 'dark') {
    if (state === 'crit') color = PALETTE.crit;
    else if (state === 'warn') color = PALETTE.warn;
  }
  const emissive = selected ? PALETTE.select : state === 'crit' ? '#ff2a1f' : state === 'warn' ? '#ff9500' : hovered ? '#9aa0a8' : '#000000';
  useFrame(({ clock }) => {
    if (!ref.current || mask != null) return;
    // parpadeo: más rápido y fuerte en crítico que en alerta
    const t = clock.elapsedTime;
    if (state === 'crit' && !selected) ref.current.emissiveIntensity = 0.05 + 0.5 * (0.5 + 0.5 * Math.sin(t * 5));
    else if (state === 'warn' && !selected) ref.current.emissiveIntensity = 0.02 + 0.28 * (0.5 + 0.5 * Math.sin(t * 3));
    else ref.current.emissiveIntensity = selected ? 0.45 : hovered ? 0.25 : 0;
  });
  if (mask != null) return <meshBasicMaterial color={id === mask ? '#ffffff' : '#000000'} side={side} toneMapped={false} />;
  return <meshStandardMaterial ref={ref} color={color} emissive={emissive} metalness={metal} roughness={rough} side={side} />;
}

export function partState(h) {
  if (h == null) return 'ok';
  if (h < 45) return 'crit';
  if (h < 70) return 'warn';
  return 'ok';
}

export function Part({ id, offset = [0, 0, 0], ctx, children, label }) {
  const explode = useContext(ExplodeCtx);
  const ref = useRef();
  const target = useMemo(() => new THREE.Vector3(), []);
  const [hover, setHover] = useState(false);
  useFrame((_, dt) => {
    if (!ref.current) return;
    target.set(offset[0] * explode, offset[1] * explode, offset[2] * explode);
    ref.current.position.lerp(target, 1 - Math.exp(-dt * 7));
  });
  // registra el punto de anclaje de la etiqueta (se proyecta a pantalla cada fotograma)
  useEffect(() => {
    if (!label || !ctx.registry || ctx.registry.has(id)) return;
    ctx.registry.set(id, { obj: ref, local: new THREE.Vector3(...label) });
    return () => ctx.registry.delete(id);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = ctx.health?.[id];
  const value = { id, state: partState(h), selected: ctx.selected === id, hovered: hover && ctx.interactive };
  const htmlProps = ctx.portal ? { portal: ctx.portal } : {};
  return (
    <group
      ref={ref}
      onClick={ctx.interactive ? (e) => { e.stopPropagation(); ctx.onSelect?.(id); } : undefined}
      onPointerOver={ctx.interactive ? (e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={ctx.interactive ? () => { setHover(false); document.body.style.cursor = ''; } : undefined}
    >
      <PartCtx.Provider value={value}>{children}</PartCtx.Provider>
      {label && ctx.callout === id && (
        <Html position={label} center zIndexRange={[5, 0]} {...htmlProps}>
          <div className={`callout callout-${value.state}`}>
            <i />
            {ctx.calloutText}
          </div>
        </Html>
      )}
      {label && ctx.interactive && hover && ctx.callout !== id && !ctx.registry && (
        <Html position={label} center zIndexRange={[6, 0]} {...htmlProps}>
          <div className="tag3d">{ctx.names?.[id] ?? id}{h != null && <b>{h}%</b>}</div>
        </Html>
      )}
    </group>
  );
}

/* ---------- primitivas ---------- */
export const Rx = [0, 0, Math.PI / 2];
export function CylX({ r, len, pos, v, seg = 32 }) {
  return (
    <mesh position={pos} rotation={Rx}>
      <cylinderGeometry args={[r, r, len, seg]} />
      <M v={v} />
    </mesh>
  );
}
export function CylY({ r, len, pos, v, seg = 28 }) {
  return (
    <mesh position={pos}>
      <cylinderGeometry args={[r, r, len, seg]} />
      <M v={v} />
    </mesh>
  );
}
export function Box({ size, pos, v, rot }) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <M v={v} />
    </mesh>
  );
}
export function FlangeX({ x, y, z = 0, r, bolts = 8 }) {
  return (
    <group position={[x, y, z]}>
      <CylX r={r} len={0.07} pos={[0, 0, 0]} v="bright" />
      {Array.from({ length: bolts }).map((_, i) => {
        const a = (i / bolts) * Math.PI * 2;
        return <CylX key={i} r={0.025} len={0.11} pos={[0, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78]} v="dark" seg={8} />;
      })}
    </group>
  );
}
export function FlangeY({ x, y, z = 0, r, bolts = 8 }) {
  return (
    <group position={[x, y, z]}>
      <CylY r={r} len={0.07} pos={[0, 0, 0]} v="bright" />
      {Array.from({ length: bolts }).map((_, i) => {
        const a = (i / bolts) * Math.PI * 2;
        return <CylY key={i} r={0.022} len={0.1} pos={[Math.cos(a) * r * 0.78, 0, Math.sin(a) * r * 0.78]} v="dark" seg={8} />;
      })}
    </group>
  );
}

