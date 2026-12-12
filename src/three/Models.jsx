import { createContext, forwardRef, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html, View, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';

/* ------------------------------------------------------------------
   Modelos procedurales + visor sin bordes.
   - Un único <Canvas> global (SceneCanvas) dibuja todos los <MachineView>
     de la página mediante drei/View → un solo contexto WebGL.
   - AutoFit recoloca la cámara cada fotograma a partir de la caja
     envolvente real del modelo (incluido el despiece): nunca se corta.
------------------------------------------------------------------- */

const PALETTE = {
  body: '#e3e6ea',
  dark: '#43474e',
  bright: '#f7f8f9',
  crit: '#ff5147',
  warn: '#ffa524',
  select: '#2fb05a',
};

const PartCtx = createContext({ id: null, state: 'ok', selected: false, hovered: false });
const ExplodeCtx = createContext(0);
// Modo máscara (renders del cajón): la pieza indicada en blanco, el resto en negro, sin luz
const MaskCtx = createContext(null);

function M({ v = 'body', metal = 0.35, rough = 0.42, color: fixed, side }) {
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

function partState(h) {
  if (h == null) return 'ok';
  if (h < 45) return 'crit';
  if (h < 70) return 'warn';
  return 'ok';
}

function Part({ id, offset = [0, 0, 0], ctx, children, label }) {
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
const Rx = [0, 0, Math.PI / 2];
function CylX({ r, len, pos, v, seg = 32 }) {
  return (
    <mesh position={pos} rotation={Rx}>
      <cylinderGeometry args={[r, r, len, seg]} />
      <M v={v} />
    </mesh>
  );
}
function CylY({ r, len, pos, v, seg = 28 }) {
  return (
    <mesh position={pos}>
      <cylinderGeometry args={[r, r, len, seg]} />
      <M v={v} />
    </mesh>
  );
}
function Box({ size, pos, v, rot }) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <M v={v} />
    </mesh>
  );
}
function FlangeX({ x, y, z = 0, r, bolts = 8 }) {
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
function FlangeY({ x, y, z = 0, r, bolts = 8 }) {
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

/* ---------- Bomba centrífuga + motor ---------- */
function Impeller() {
  const ref = useRef();
  useFrame((_, dt) => ref.current && (ref.current.rotation.x += dt * 1.2));
  return (
    <group ref={ref} position={[-1.15, 1.0, 0]}>
      <CylX r={0.4} len={0.05} pos={[0.04, 0, 0]} v="bright" />
      <CylX r={0.12} len={0.16} pos={[0, 0, 0]} />
      {Array.from({ length: 7 }).map((_, i) => (
        <Box key={i} size={[0.1, 0.34, 0.035]} pos={[-0.03, Math.cos((i / 7) * Math.PI * 2) * 0.22, Math.sin((i / 7) * Math.PI * 2) * 0.22]} rot={[(i / 7) * Math.PI * 2 + 0.5, 0, 0]} />
      ))}
    </group>
  );
}

function PumpModel({ ctx }) {
  const ribs = 20;
  return (
    <group position={[0.1, 0, 0]}>
      <Part id="base" offset={[0, -0.55, 0]} ctx={ctx} label={[0, 0.3, 0.7]}>
        <Box size={[5.0, 0.1, 1.3]} pos={[0, 0.05, 0]} />
        <Box size={[5.0, 0.24, 0.08]} pos={[0, 0.12, 0.62]} />
        <Box size={[5.0, 0.24, 0.08]} pos={[0, 0.12, -0.62]} />
        {[-2.1, 0, 2.1].map((x) => <Box key={x} size={[0.18, 0.12, 0.08]} pos={[x, 0.2, 0.68]} v="dark" />)}
      </Part>
      <Part id="casing" offset={[-1.5, 0.35, 0]} ctx={ctx} label={[-1.55, 1.75, 0.5]}>
        <CylX r={0.62} len={0.42} pos={[-1.55, 1.0, 0]} />
        <mesh position={[-1.55, 1.0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.6, 0.14, 16, 40]} />
          <M />
        </mesh>
        <CylX r={0.21} len={0.55} pos={[-2.0, 1.0, 0]} />
        <FlangeX x={-2.3} y={1.0} r={0.36} />
        <CylY r={0.17} len={0.5} pos={[-1.55, 1.75, 0]} />
        <FlangeY x={-1.55} y={2.02} r={0.3} />
        <Box size={[0.45, 0.5, 0.7]} pos={[-1.55, 0.35, 0]} />
      </Part>
      <Part id="impeller" offset={[-0.9, 0.35, 0]} ctx={ctx} label={[-1.15, 1.55, 0.4]}>
        <Impeller />
      </Part>
      <Part id="seal" offset={[-0.45, 0.35, 0]} ctx={ctx} label={[-0.85, 1.35, 0.3]}>
        {[-0.92, -0.8].map((x) => (
          <mesh key={x} position={[x, 1.0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.15, 0.045, 12, 28]} />
            <M v="bright" />
          </mesh>
        ))}
        <CylX r={0.12} len={0.25} pos={[-0.86, 1.0, 0]} v="dark" />
      </Part>
      <Part id="bearing" offset={[0, 0.35, 0]} ctx={ctx} label={[-0.35, 1.5, 0.4]}>
        <CylX r={0.28} len={0.72} pos={[-0.35, 1.0, 0]} />
        <CylX r={0.32} len={0.08} pos={[-0.72, 1.0, 0]} v="bright" />
        <Box size={[0.5, 0.78, 0.55]} pos={[-0.35, 0.5, 0]} />
        <Box size={[0.7, 0.08, 0.8]} pos={[-0.35, 0.12, 0]} />
        <CylX r={0.055} len={1.35} pos={[-0.55, 1.0, 0]} v="dark" />
      </Part>
      <Part id="coupling" offset={[0.5, 0.35, 0]} ctx={ctx} label={[0.3, 1.5, 0.4]}>
        <CylX r={0.19} len={0.15} pos={[0.17, 1.0, 0]} v="dark" />
        <CylX r={0.19} len={0.15} pos={[0.4, 1.0, 0]} v="dark" />
        <mesh position={[0.29, 1.0, 0]} rotation={[Math.PI / 2, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.34, 0.34, 0.6, 28, 1, true, 0, Math.PI]} />
          <M color="#d9dde2" side={THREE.DoubleSide} metal={0.3} rough={0.5} />
        </mesh>
        <Box size={[0.6, 0.12, 0.7]} pos={[0.29, 0.62, 0]} />
        <Box size={[0.1, 0.5, 0.5]} pos={[0.29, 0.35, 0]} />
      </Part>
      <Part id="motor" offset={[1.1, 0.35, 0]} ctx={ctx} label={[1.45, 1.95, 0]}>
        <CylX r={0.55} len={1.5} pos={[1.4, 1.0, 0]} />
        {Array.from({ length: ribs }).map((_, i) => {
          const a = (i / ribs) * Math.PI * 2;
          return <Box key={i} size={[1.38, 0.035, 0.1]} pos={[1.42, 1.0 + Math.sin(a) * 0.58, Math.cos(a) * 0.58]} rot={[-a, 0, 0]} />;
        })}
        <CylX r={0.6} len={0.12} pos={[0.62, 1.0, 0]} v="bright" />
        <CylX r={0.6} len={0.12} pos={[2.18, 1.0, 0]} v="bright" />
        <CylX r={0.52} len={0.42} pos={[2.45, 1.0, 0]} />
        <CylX r={0.06} len={0.3} pos={[0.45, 1.0, 0]} v="dark" />
        <Box size={[0.48, 0.3, 0.48]} pos={[1.3, 1.68, 0]} />
        <Box size={[0.52, 0.06, 0.52]} pos={[1.3, 1.85, 0]} v="bright" />
        <CylX r={0.06} len={0.12} pos={[1.3, 1.68, 0.28]} v="dark" />
        <Box size={[0.3, 0.42, 1.05]} pos={[0.95, 0.38, 0]} />
        <Box size={[0.3, 0.42, 1.05]} pos={[1.9, 0.38, 0]} />
      </Part>
    </group>
  );
}

/* ---------- Recipiente horizontal ---------- */
function TankModel({ ctx }) {
  return (
    <group>
      <Part id="shell" ctx={ctx} label={[0, 2.1, 0.8]}>
        <CylX r={0.75} len={2.8} pos={[0, 1.25, 0]} />
        {[-0.9, 0, 0.9].map((x) => <CylX key={x} r={0.765} len={0.04} pos={[x, 1.25, 0]} v="bright" />)}
      </Part>
      <Part id="heads" offset={[-0.7, 0, 0]} ctx={ctx} label={[-1.7, 1.25, 0.6]}>
        <mesh position={[-1.4, 1.25, 0]} scale={[0.42, 1, 1]}>
          <sphereGeometry args={[0.75, 32, 24, Math.PI, Math.PI]} />
          <M />
        </mesh>
        <CylX r={0.18} len={0.3} pos={[-1.85, 1.25, 0]} />
        <FlangeX x={-2.0} y={1.25} r={0.27} />
      </Part>
      <Part id="heads" offset={[0.7, 0, 0]} ctx={ctx}>
        <mesh position={[1.4, 1.25, 0]} scale={[0.42, 1, 1]}>
          <sphereGeometry args={[0.75, 32, 24, 0, Math.PI]} />
          <M />
        </mesh>
      </Part>
      <Part id="manway" offset={[0, 0.8, 0]} ctx={ctx} label={[0.2, 2.5, 0]}>
        <CylY r={0.28} len={0.32} pos={[0.2, 2.08, 0]} />
        <FlangeY x={0.2} y={2.26} r={0.38} bolts={12} />
        <Box size={[0.1, 0.12, 0.3]} pos={[0.2, 2.36, 0]} v="dark" />
      </Part>
      <Part id="nozzles" offset={[0, 0.5, 0]} ctx={ctx} label={[-0.9, 2.4, 0]}>
        {[-0.9, 1.0].map((x) => (
          <group key={x}>
            <CylY r={0.1} len={0.32} pos={[x, 2.05, 0]} />
            <FlangeY x={x} y={2.22} r={0.17} bolts={6} />
          </group>
        ))}
        <CylY r={0.08} len={0.25} pos={[0.4, 0.42, 0]} />
        <FlangeY x={0.4} y={0.3} r={0.14} bolts={6} />
      </Part>
      <Part id="saddles" offset={[0, -0.45, 0]} ctx={ctx} label={[0.85, 0.3, 0.8]}>
        {[-0.85, 0.85].map((x) => (
          <group key={x}>
            <Box size={[0.22, 0.55, 1.1]} pos={[x, 0.32, 0]} />
            <Box size={[0.34, 0.08, 1.35]} pos={[x, 0.04, 0]} v="dark" />
            <Box size={[0.28, 0.12, 1.2]} pos={[x, 0.6, 0]} v="bright" />
          </group>
        ))}
      </Part>
    </group>
  );
}

/* ---------- Intercambiador carcasa-tubos ---------- */
function ShellModel({ ctx }) {
  const tubes = useMemo(() => {
    const pts = [[0, 0]];
    [0.2, 0.38].forEach((r, k) => {
      const n = k === 0 ? 6 : 12;
      for (let i = 0; i < n; i++) pts.push([Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);
    });
    return pts;
  }, []);
  return (
    <group>
      <Part id="shell" ctx={ctx} label={[0.2, 1.95, 0.6]}>
        <CylX r={0.55} len={2.5} pos={[0, 1.15, 0]} />
        <FlangeX x={-1.25} y={1.15} r={0.68} bolts={16} />
        <FlangeX x={1.25} y={1.15} r={0.68} bolts={16} />
        {[-0.7, 0.8].map((x, i) => (
          <group key={x}>
            <CylY r={0.13} len={0.36} pos={[x, i ? 0.62 : 1.8, 0]} />
            <FlangeY x={x} y={i ? 0.45 : 1.98} r={0.2} bolts={6} />
          </group>
        ))}
      </Part>
      <Part id="bundle" offset={[-2.1, 0.25, 0]} ctx={ctx} label={[-0.3, 1.15, 0.6]}>
        {tubes.map(([y, z], i) => <CylX key={i} r={0.035} len={2.6} pos={[0, 1.15 + y, z]} v="bright" seg={8} />)}
        <CylX r={0.5} len={0.05} pos={[-1.25, 1.15, 0]} v="bright" />
        {[-0.5, 0.3].map((x) => <CylX key={x} r={0.5} len={0.02} pos={[x, 1.15, 0]} v="dark" />)}
      </Part>
      <Part id="channel" offset={[-1.1, 0, 0]} ctx={ctx} label={[-1.6, 2.05, 0]}>
        <CylX r={0.56} len={0.6} pos={[-1.6, 1.15, 0]} />
        <FlangeX x={-1.92} y={1.15} r={0.68} bolts={16} />
        <CylX r={0.68} len={0.06} pos={[-1.98, 1.15, 0]} v="bright" />
        {[1.82, 0.48].map((y) => (
          <group key={y}>
            <CylY r={0.13} len={0.3} pos={[-1.6, y, 0]} />
            <FlangeY x={-1.6} y={y > 1 ? 1.98 : 0.32} r={0.2} bolts={6} />
          </group>
        ))}
      </Part>
      <Part id="cover" offset={[0.8, 0, 0]} ctx={ctx} label={[1.75, 1.7, 0]}>
        <CylX r={0.56} len={0.25} pos={[1.4, 1.15, 0]} />
        <mesh position={[1.52, 1.15, 0]} scale={[0.5, 1, 1]}>
          <sphereGeometry args={[0.56, 32, 20, 0, Math.PI]} />
          <M />
        </mesh>
      </Part>
      <Part id="saddles" offset={[0, -0.45, 0]} ctx={ctx} label={[0.7, 0.3, 0.7]}>
        {[-0.7, 0.75].map((x) => (
          <group key={x}>
            <Box size={[0.2, 0.62, 0.9]} pos={[x, 0.33, 0]} />
            <Box size={[0.3, 0.07, 1.1]} pos={[x, 0.035, 0]} v="dark" />
          </group>
        ))}
      </Part>
    </group>
  );
}

/* ---------- Intercambiador de placas ---------- */
function PlatePack() {
  const explode = useContext(ExplodeCtx);
  const ref = useRef();
  useFrame((_, dt) => {
    if (!ref.current) return;
    const s = 1 + explode * 0.9;
    ref.current.scale.x += (s - ref.current.scale.x) * (1 - Math.exp(-dt * 7));
  });
  return (
    <group ref={ref} position={[-0.72, 0, 0]}>
      {Array.from({ length: 26 }).map((_, i) => (
        <group key={i} position={[0.03 + i * 0.045, 1.05, 0]}>
          <Box size={[0.022, 1.55, 0.78]} pos={[0, 0, 0]} v="bright" />
          <Box size={[0.024, 1.5, 0.05]} pos={[0.012, 0, 0.36]} v="dark" />
        </group>
      ))}
    </group>
  );
}
function PlateModel({ ctx }) {
  return (
    <group position={[-0.2, 0, 0]}>
      <Part id="fixed" offset={[-0.5, 0, 0]} ctx={ctx} label={[-0.85, 2.15, 0]}>
        <Box size={[0.2, 1.95, 1.0]} pos={[-0.85, 1.07, 0]} />
        <Box size={[0.4, 0.08, 1.1]} pos={[-0.85, 0.04, 0]} v="dark" />
      </Part>
      <Part id="ports" offset={[-1.0, 0, 0]} ctx={ctx} label={[-1.35, 1.95, 0.32]}>
        {[[1.65, 0.28], [1.65, -0.28], [0.48, 0.28], [0.48, -0.28]].map(([y, z], i) => (
          <group key={i}>
            <CylX r={0.09} len={0.32} pos={[-1.1, y, z]} />
            <FlangeX x={-1.28} y={y} z={z} r={0.15} bolts={6} />
          </group>
        ))}
      </Part>
      <Part id="pack" offset={[0.15, 0, 0]} ctx={ctx} label={[-0.1, 1.95, 0.45]}>
        <PlatePack />
      </Part>
      <Part id="pressure" offset={[0.85, 0, 0]} ctx={ctx} label={[0.62, 2.1, 0]}>
        <Box size={[0.16, 1.85, 0.95]} pos={[0.62, 1.05, 0]} />
      </Part>
      <Part id="bars" ctx={ctx} label={[1.3, 2.15, 0]}>
        <CylX r={0.05} len={2.8} pos={[0.45, 2.0, 0]} v="bright" />
        <CylX r={0.04} len={2.8} pos={[0.45, 0.15, 0]} v="bright" />
        <Box size={[0.14, 2.1, 0.14]} pos={[1.85, 1.05, 0]} />
        <Box size={[0.4, 0.08, 0.5]} pos={[1.85, 0.04, 0]} v="dark" />
        {[[1.75, 0.55], [1.75, -0.55], [0.35, 0.55], [0.35, -0.55]].map(([y, z], i) => (
          <CylX key={i} r={0.025} len={2.05} pos={[0, y, z]} v="dark" seg={10} />
        ))}
      </Part>
    </group>
  );
}

/* ---------- Armario de control de motores ---------- */
function CabinetModel({ ctx }) {
  return (
    <group>
      <Part id="enclosure" ctx={ctx} label={[0, 2.45, 0]}>
        <Box size={[1.6, 2.2, 0.06]} pos={[0, 1.25, -0.33]} />
        <Box size={[0.06, 2.2, 0.7]} pos={[-0.77, 1.25, 0]} />
        <Box size={[0.06, 2.2, 0.7]} pos={[0.77, 1.25, 0]} />
        <Box size={[1.6, 0.06, 0.7]} pos={[0, 2.33, 0]} />
        <Box size={[1.6, 0.06, 0.7]} pos={[0, 0.17, 0]} />
        <Box size={[1.66, 0.14, 0.76]} pos={[0, 0.07, 0]} v="dark" />
        <Box size={[1.4, 1.9, 0.02]} pos={[0, 1.25, -0.29]} v="bright" />
      </Part>
      <Part id="door" offset={[0, 0, 1.0]} ctx={ctx} label={[0.35, 1.9, 0.4]}>
        <Box size={[1.56, 2.14, 0.05]} pos={[0, 1.25, 0.36]} />
        <Box size={[0.05, 0.3, 0.06]} pos={[0.62, 1.25, 0.41]} v="dark" />
        <Box size={[0.5, 0.3, 0.02]} pos={[-0.3, 1.85, 0.39]} v="bright" />
        {[-0.25, 0.25].map((x) => <Box key={x} size={[0.36, 0.36, 0.02]} pos={[x, 0.55, 0.39]} v="dark" />)}
      </Part>
      <Part id="drive" offset={[0, 0, 0.55]} ctx={ctx} label={[-0.3, 1.6, 0.2]}>
        <Box size={[0.5, 0.85, 0.3]} pos={[-0.3, 1.15, -0.12]} />
        <Box size={[0.3, 0.14, 0.02]} pos={[-0.3, 1.4, 0.04]} v="dark" />
        <Box size={[0.5, 0.06, 0.3]} pos={[-0.3, 0.72, -0.12]} v="dark" />
      </Part>
      <Part id="breakers" offset={[0, 0, 0.4]} ctx={ctx} label={[0.35, 1.95, 0.2]}>
        <Box size={[0.6, 0.05, 0.08]} pos={[0.32, 1.75, -0.2]} v="dark" />
        {Array.from({ length: 6 }).map((_, i) => (
          <Box key={i} size={[0.08, 0.22, 0.16]} pos={[0.07 + i * 0.1, 1.75, -0.14]} v="bright" />
        ))}
        {Array.from({ length: 4 }).map((_, i) => (
          <Box key={i} size={[0.12, 0.3, 0.18]} pos={[0.12 + i * 0.14, 1.2, -0.13]} />
        ))}
      </Part>
      <Part id="fans" offset={[0, 0.55, 0]} ctx={ctx} label={[0, 2.75, 0]}>
        {[-0.4, 0.4].map((x) => (
          <group key={x}>
            <CylY r={0.22} len={0.12} pos={[x, 2.42, 0]} />
            <CylY r={0.18} len={0.02} pos={[x, 2.49, 0]} v="dark" />
          </group>
        ))}
      </Part>
    </group>
  );
}

const MODELS = { pump: PumpModel, tank: TankModel, shell: ShellModel, plate: PlateModel, cabinet: CabinetModel };
const SHADOW_SCALE = { pump: 9, tank: 6.5, shell: 8, plate: 5.5, cabinet: 4 };

/* ---------- Encuadre automático por caja envolvente ---------- */
const UP = new THREE.Vector3(0, 1, 0);
// padPx: píxeles reservados a cada lado (columnas de etiquetas) que el modelo no debe invadir
function AutoFit({ target, margin = 1.12, dir = [0.62, 0.38, 0.8], floorRef, padPx = 0, padY = 0, portal, resetKey }) {
  const { camera, controls } = useThree();
  const tmp = useMemo(
    () => ({ box: new THREE.Box3(), c: new THREE.Vector3(), d: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), v: new THREE.Vector3(), p: new THREE.Vector3(), first: true }),
    []
  );
  useEffect(() => { tmp.first = true; }, [resetKey, tmp]);
  useFrame((_, dt) => {
    const g = target.current;
    if (!g) return;
    const { box, c, d, x, y, v, p } = tmp;
    box.setFromObject(g);
    if (box.isEmpty()) return;
    box.getCenter(c);
    if (controls && !tmp.first) d.copy(camera.position).sub(controls.target).normalize();
    else d.set(dir[0], dir[1], dir[2]).normalize();
    x.crossVectors(UP, d).normalize();
    y.crossVectors(d, x).normalize();
    const W = portal?.current?.clientWidth || 0;
    const Hh = portal?.current?.clientHeight || 0;
    const usable = W > 0 ? Math.max(0.35, 1 - (2 * padPx) / W) : 1;
    const usableV = Hh > 0 ? Math.max(0.4, 1 - (2 * padY) / Hh) : 1;
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * usableV;
    const th = (tv / usableV) * camera.aspect * usable;
    let D = 0;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      const cx = v.dot(x), cy = v.dot(y), cz = v.dot(d);
      D = Math.max(D, cz + Math.abs(cx) / th, cz + Math.abs(cy) / tv);
    }
    D *= margin;
    p.copy(c).addScaledVector(d, D);
    const k = tmp.first ? 1 : 1 - Math.exp(-dt * 5);
    camera.position.lerp(p, k);
    if (controls) { controls.target.lerp(c, k); if (tmp.first) controls.update(); }
    else camera.lookAt(c);
    if (floorRef?.current) floorRef.current.position.y = box.min.y - 0.002;
    tmp.first = false;
  });
  return null;
}

// Proyecta los anclajes de las piezas a píxeles del visor (los lee la capa de etiquetas)
function LabelProjector({ registry, out, portal }) {
  const { camera } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const el = portal?.current;
    if (!el) return;
    const W = el.clientWidth, H = el.clientHeight;
    const pts = {};
    registry.forEach(({ obj, local }, id) => {
      if (!obj.current) return;
      v.copy(local);
      obj.current.localToWorld(v);
      v.project(camera);
      if (v.z > 1) return;
      pts[id] = { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
    });
    out.current = pts;
  });
  return null;
}

function Turntable({ children, speed }) {
  const ref = useRef();
  useFrame((_, dt) => { if (ref.current && speed) ref.current.rotation.y += dt * speed; });
  return <group ref={ref}>{children}</group>;
}

// Pequeña entrada al cambiar de máquina: gira desde −30° hasta su pose
function Entrance({ children, id }) {
  const ref = useRef();
  const t = useRef(0);
  useEffect(() => { t.current = 0; }, [id]);
  useFrame((_, dt) => {
    if (!ref.current || t.current >= 1) return;
    t.current = Math.min(1, t.current + dt * 1.8);
    const e = 1 - Math.pow(1 - t.current, 3);
    ref.current.rotation.y = (1 - e) * -0.5;
  });
  return <group ref={ref}>{children}</group>;
}

export const SIDE_VIEW = [0.14, 0.26, 1];

export function MachineScene({
  type,
  id,
  health = {},
  names,
  explode = 0,
  selected,
  onSelect,
  callout,
  calloutText,
  portal,
  interactive = false,
  spin = 0,
  liveShadow = true,
  margin = 1.12,
  dir,
  padPx = 0,
  padY = 0,
  labelsOut,
  mask = null,
  shadow = true,
}) {
  const Model = MODELS[type] ?? PumpModel;
  const registry = useMemo(() => (labelsOut ? new Map() : null), [labelsOut, type]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { health, names, selected, onSelect, callout, calloutText, interactive, portal, registry };
  const group = useRef();
  const floor = useRef();
  return (
    <>
      <PerspectiveCamera makeDefault fov={28} position={[6, 4, 8]} near={0.1} far={200} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#ffffff', '#c9ccd1', 0.75]} />
      <directionalLight position={[5, 9, 6]} intensity={1.5} />
      <directionalLight position={[-6, 3, -3]} intensity={0.45} />
      <group ref={group}>
        <Entrance id={id ?? type}>
          <Turntable speed={spin}>
            <ExplodeCtx.Provider value={explode}>
              <MaskCtx.Provider value={mask}>
                <Model key={type} ctx={ctx} />
              </MaskCtx.Provider>
            </ExplodeCtx.Provider>
          </Turntable>
        </Entrance>
      </group>
      <group ref={floor}>
        {shadow && mask == null && <ContactShadows key={id ?? type} opacity={0.32} scale={SHADOW_SCALE[type] ?? 8} blur={2.6} far={3} resolution={256} frames={liveShadow ? Infinity : 60} color="#3a3f47" />}
      </group>
      {interactive && <OrbitControls makeDefault enablePan={false} enableZoom={false} minPolarAngle={0.25} maxPolarAngle={Math.PI / 2.1} />}
      <AutoFit target={group} margin={margin} floorRef={floor} dir={dir} padPx={padPx} padY={padY} portal={portal} resetKey={id ?? type} />
      {labelsOut && <LabelProjector registry={registry} out={labelsOut} portal={portal} />}
    </>
  );
}

/* Etiquetas de todas las piezas en dos columnas, con línea guía hasta su anclaje.
   Se recolocan cada fotograma escribiendo directamente en el DOM (sin re-render). */
function PartLabels({ data, parts, selected, onSelect, mode }) {
  const box = useRef();
  const labs = useRef({});
  const lines = useRef({});
  const dots = useRef({});
  useEffect(() => {
    let raf;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = box.current;
      if (!el) return;
      const W = el.clientWidth, H = el.clientHeight;
      const pts = data.current || {};
      const items = parts.map((p) => ({ p, pt: pts[p.id] })).filter((i) => i.pt);
      parts.forEach((p) => { if (!pts[p.id] && labs.current[p.id]) { labs.current[p.id].style.opacity = 0; lines.current[p.id]?.setAttribute('points', ''); } });
      if (mode === 'tb') {
        // filas arriba / abajo: los anclajes más altos van a la fila superior
        const byY = [...items].sort((a, b) => a.pt.y - b.pt.y);
        const half = Math.ceil(byY.length / 2);
        [byY.slice(0, half), byY.slice(half)].forEach((group, r) => {
          group.sort((a, b) => a.pt.x - b.pt.x);
          group.forEach((i) => { i.w = labs.current[i.p.id]?.offsetWidth || 120; });
          // si no caben en una línea, se reparten en varias
          const linesOf = [[]];
          let acc = 0;
          group.forEach((i) => {
            if (acc + i.w + 8 > W - 8 && linesOf[linesOf.length - 1].length) { linesOf.push([]); acc = 0; }
            linesOf[linesOf.length - 1].push(i);
            acc += i.w + 8;
          });
          linesOf.forEach((row, li) => {
          row.forEach((i) => { i.lx = i.pt.x - i.w / 2; });
          let minX = 4;
          row.forEach((i) => { i.lx = Math.max(minX, i.lx); minX = i.lx + i.w + 8; });
          let maxX = W - 4;
          for (let k = row.length - 1; k >= 0; k--) { const i = row[k]; i.lx = Math.min(i.lx, maxX - i.w); maxX = i.lx - 8; }
          const ly = r === 0 ? 4 + li * 34 : H - 32 - li * 34;
          row.forEach((i) => {
            const lab = labs.current[i.p.id], line = lines.current[i.p.id], dot = dots.current[i.p.id];
            if (!lab || !line) return;
            lab.style.transform = `translate(${i.lx}px, ${ly}px)`;
            lab.style.opacity = 1;
            const cx = i.lx + i.w / 2;
            const ey = r === 0 ? ly + 28 : ly;
            const ky = r === 0 ? ey + 10 : ey - 10;
            line.setAttribute('points', `${cx},${ey} ${cx},${ky} ${i.pt.x},${i.pt.y}`);
            dot.setAttribute('cx', i.pt.x);
            dot.setAttribute('cy', i.pt.y);
          });
          });
        });
        return;
      }
      const sorted = [...items].sort((a, b) => a.pt.x - b.pt.x);
      const half = Math.ceil(sorted.length / 2);
      const sides = [sorted.slice(0, half), sorted.slice(half)];
      parts.forEach((p) => { if (!pts[p.id] && labs.current[p.id]) { labs.current[p.id].style.opacity = 0; lines.current[p.id]?.setAttribute('points', ''); } });
      sides.forEach((arr, s) => {
        arr.sort((a, b) => a.pt.y - b.pt.y);
        const gap = 34;
        let y = 6;
        arr.forEach((i) => { i.ly = Math.max(y, i.pt.y - 14); y = i.ly + gap; });
        let maxY = H - 32;
        for (let k = arr.length - 1; k >= 0; k--) { if (arr[k].ly > maxY) arr[k].ly = maxY; maxY = arr[k].ly - gap; }
        arr.forEach((i) => {
          const lab = labs.current[i.p.id];
          const line = lines.current[i.p.id];
          const dot = dots.current[i.p.id];
          if (!lab || !line) return;
          const w = lab.offsetWidth;
          const x = s === 0 ? 4 : W - 4 - w;
          lab.style.transform = `translate(${x}px, ${i.ly}px)`;
          lab.style.opacity = 1;
          const ex = s === 0 ? x + w : x;
          const ey = i.ly + 14;
          const kx = s === 0 ? ex + 14 : ex - 14;
          line.setAttribute('points', `${ex},${ey} ${kx},${ey} ${i.pt.x},${i.pt.y}`);
          dot.setAttribute('cx', i.pt.x);
          dot.setAttribute('cy', i.pt.y);
        });
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [parts, data, mode]);
  return (
    <div ref={box} className="plabels" aria-hidden={false}>
      <svg className="plabels-svg">
        {parts.map((p) => (
          <g key={p.id} className={`pl-${p.state ?? partState(p.health)}${selected === p.id ? ' pl-on' : ''}`}>
            <polyline ref={(e) => (lines.current[p.id] = e)} fill="none" />
            <circle ref={(e) => (dots.current[p.id] = e)} r="3" />
          </g>
        ))}
      </svg>
      {parts.map((p) => {
        const st = p.state ?? partState(p.health);
        return (
          <button
            key={p.id}
            ref={(e) => (labs.current[p.id] = e)}
            className={`plabel pl-${st}${selected === p.id ? ' on' : ''}`}
            style={{ opacity: 0 }}
            onClick={(e) => { e.stopPropagation(); onSelect?.(p.id); }}
            title={p.health != null ? `${p.name}: ${p.health}%` : p.badge ? `${p.name}: repuesto ${p.badge}` : p.name}
          >
            {st !== 'ok' && <svg className="pl-warn" viewBox="0 0 24 24" width="13" height="13"><path d="M12 3 2 21h20L12 3z" fill="currentColor" /><path d="M12 10v5M12 18v.01" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>}
            <span>{p.name}</span>
            {p.health != null ? <b>{p.health}%</b> : p.badge ? <b>{p.badge}</b> : null}
          </button>
        );
      })}
    </div>
  );
}

/* Visor sin bordes que se dibuja en el canvas global.
   labels: muestra todas las piezas con líneas guía (requiere `parts`). */
export const MachineView = forwardRef(function MachineView({ className, style, labels = false, parts, labelPad = 170, ...scene }, _ref) {
  const ref = useRef();
  const wrap = useRef();
  const out = useRef({});
  const showLabels = labels && parts?.length;
  // visor apaisado → etiquetas arriba y abajo; si no, a los lados
  const [mode, setMode] = useState('lr');
  const [vw, setVw] = useState(800);
  useEffect(() => {
    if (!showLabels || !wrap.current) return;
    const ro = new ResizeObserver(([e]) => setVw(e.contentRect.width) || setMode(e.contentRect.width / Math.max(1, e.contentRect.height) > 1.55 || e.contentRect.width < 760 ? 'tb' : 'lr'));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [showLabels]);
  return (
    <div ref={wrap} className={className} style={{ position: 'relative', width: '100%', height: '100%', ...style }}>
      <View ref={ref} style={{ position: 'absolute', inset: 0 }}>
        <MachineScene {...scene} portal={ref} labelsOut={showLabels ? out : undefined} padPx={showLabels && mode === 'lr' ? labelPad : 0} padY={showLabels && mode === 'tb' ? 16 + 34 * Math.ceil(Math.ceil(parts.length / 2) / Math.max(1, Math.floor((vw - 8) / 158))) : 0} />
      </View>
      {showLabels && <PartLabels data={out} parts={parts} selected={scene.selected} onSelect={scene.onSelect} mode={mode} />}
    </div>
  );
});

/* Canvas global: fijo detrás de la interfaz, transparente */
export function SceneCanvas({ eventSource, onCreated }) {
  return (
    <Canvas
      eventSource={eventSource}
      onCreated={onCreated}
      className="scene-canvas"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
    >
      <View.Port />
    </Canvas>
  );
}
