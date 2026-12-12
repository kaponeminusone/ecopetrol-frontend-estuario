/* Modelos 3D fieles de la bomba ACT-014 y el motor ACT-012, y cajas para el resto de equipos.
   La geometría de ACT-014 y ACT-012 está adaptada de farid15berrio10-a11y/demo-de-fary
   (src/lib/pump3d-scene.ts @ 23aaed7, licencia MIT, copia en public/model-3d-LICENSE.txt):
   mismas piezas, cotas y direcciones de despiece, con la paleta de esta interfaz. */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { M, Part } from './kit';

const CY = 1.6;           // altura del eje
const HALF_PI = Math.PI / 2;

// Materiales del modelo original → paleta de la interfaz
const MAT = {
  casing: { v: 'body' },
  castIron: { color: '#cdd1d6', rough: 0.6, metal: 0.4 },
  motor: { v: 'body' },
  motorDark: { color: '#d3d7dc' },
  steel: { v: 'bright', metal: 0.75, rough: 0.3 },
  dark: { v: 'dark' },
  bronze: { color: '#c9a46a', metal: 0.8, rough: 0.32 },
  elastomer: { color: '#e08a4a', rough: 0.6, metal: 0.1 },
  amber: { color: '#f0b44c', rough: 0.25, metal: 0.1 },
  guard: { color: '#d9dde2', metal: 0.3, rough: 0.5, side: THREE.DoubleSide },
  hazard: { color: '#e3c24f', rough: 0.6, metal: 0.1 },
};

/* ---------- primitivas con material ---------- */
// Cilindro a lo largo de X (r1 hacia −X, r2 hacia +X), Y o Z
function Cyl({ axis = 'x', r1, r2 = r1, len, pos, mat = MAT.casing, seg = 32, open = false, rot }) {
  const rotation = rot ?? (axis === 'x' ? [0, 0, HALF_PI] : axis === 'z' ? [HALF_PI, 0, 0] : [0, 0, 0]);
  return (
    <mesh position={pos} rotation={rotation}>
      <cylinderGeometry args={[r1, r2, len, seg, 1, open]} />
      <M {...mat} side={open ? THREE.DoubleSide : mat.side} />
    </mesh>
  );
}
function Blk({ size, pos, mat = MAT.casing, rot }) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <M {...mat} />
    </mesh>
  );
}
// Toro en el plano YZ (anillo alrededor del eje X)
function RingX({ r, tube, pos, mat = MAT.casing, seg = 40 }) {
  return (
    <mesh position={pos} rotation={[0, HALF_PI, 0]}>
      <torusGeometry args={[r, tube, 12, seg]} />
      <M {...mat} />
    </mesh>
  );
}
function BoltsX({ x, r, n, bolt = 0.045, len = 0.2, y = CY }) {
  return Array.from({ length: n }).map((_, i) => {
    const a = (i / n) * Math.PI * 2;
    return <Cyl key={i} r1={bolt} len={len} seg={10} pos={[x, y + Math.cos(a) * r, Math.sin(a) * r]} mat={MAT.steel} />;
  });
}
function BoltsY({ x, z = 0, y, r, n }) {
  return Array.from({ length: n }).map((_, i) => {
    const a = (i / n) * Math.PI * 2;
    return <Cyl key={i} axis="y" r1={0.045} len={0.2} seg={10} pos={[x + Math.cos(a) * r, y, z + Math.sin(a) * r]} mat={MAT.steel} />;
  });
}
// Conjunto que gira sobre el eje de la máquina (rodete, acople, ventilador)
function SpinX({ speed = 2.4, children }) {
  const ref = useRef();
  useFrame((_, dt) => ref.current && (ref.current.rotation.x += dt * speed));
  return (
    <group position={[0, CY, 0]}>
      <group ref={ref}>{children}</group>
    </group>
  );
}
function Bancada({ length, cx, pads }) {
  return (
    <>
      <Blk size={[length, 0.22, 2.3]} pos={[cx, 0.24, 0]} mat={MAT.dark} />
      <Blk size={[length - 0.3, 0.06, 2.0]} pos={[cx, 0.38, 0]} mat={MAT.castIron} />
      <Blk size={[length, 0.16, 0.03]} pos={[cx, 0.24, 1.16]} mat={MAT.hazard} />
      {pads.flatMap((px) => [-0.95, 0.95].map((pz) => (
        <Cyl key={`${px}${pz}`} axis="y" r1={0.22} r2={0.26} len={0.14} seg={20} pos={[px, 0.07, pz]} mat={MAT.dark} />
      )))}
    </>
  );
}

/* ================= Bomba ACT-014 ================= */
export function Act014Model({ ctx }) {
  return (
    <group>
      <Part id="succion" offset={[-2.0, 0, 0]} ctx={ctx} label={[-4.45, CY + 0.55, 0]}>
        <Cyl r1={0.42} len={0.85} pos={[-2.75, CY, 0]} />
        <Cyl r1={0.64} len={0.12} pos={[-3.2, CY, 0]} mat={MAT.dark} />
        <BoltsX x={-3.28} r={0.52} n={8} />
        <Cyl r1={0.4} len={1.1} seg={36} pos={[-3.85, CY, 0]} mat={MAT.castIron} />
        <Cyl r1={0.62} len={0.12} pos={[-4.45, CY, 0]} mat={MAT.dark} />
        <Cyl r1={0.34} len={0.04} pos={[-4.52, CY, 0]} mat={MAT.dark} />
        <BoltsX x={-4.53} r={0.5} n={8} />
      </Part>

      <Part id="carcasa" offset={[-1.35, 0, 0]} ctx={ctx} label={[-1.9, CY + 1.2, 0.2]}>
        <Cyl r1={1.05} len={0.95} seg={48} pos={[-1.9, CY, 0]} />
        <RingX r={0.88} tube={0.13} pos={[-2.34, CY, 0]} seg={48} />
        <Cyl r1={0.82} len={0.1} pos={[-1.4, CY, 0]} />
        {[-1, 1].map((zs) => (
          <group key={zs}>
            <Blk size={[0.5, 0.8, 0.18]} pos={[-1.9, 0.72, zs * 0.55]} />
            <Blk size={[0.7, 0.12, 0.34]} pos={[-1.9, 0.4, zs * 0.55]} mat={MAT.dark} />
            <Cyl axis="y" r1={0.05} len={0.14} seg={6} pos={[-2.12, 0.5, zs * 0.55]} mat={MAT.steel} />
            <Cyl axis="y" r1={0.05} len={0.14} seg={6} pos={[-1.68, 0.5, zs * 0.55]} mat={MAT.steel} />
          </group>
        ))}
        <Cyl axis="y" r1={0.07} len={0.16} seg={6} pos={[-2.3, CY + 1.02, 0.3]} mat={MAT.steel} />
        {/* placa de características */}
        <Blk size={[1.02, 0.54, 0.05]} pos={[-1.9, CY - 0.28, 1.0]} mat={MAT.dark} />
        <Blk size={[0.9, 0.42, 0.01]} pos={[-1.9, CY - 0.28, 1.03]} mat={MAT.steel} />
      </Part>

      <Part id="descarga" offset={[0, 1.0, 0]} ctx={ctx} label={[-1.45, 4.6, 0]}>
        <Cyl axis="y" r1={0.55} r2={0.42} len={0.55} pos={[-1.45, 2.55, 0]} />
        <Cyl axis="y" r1={0.38} len={0.7} pos={[-1.45, 3.05, 0]} />
        <Cyl axis="y" r1={0.6} len={0.12} pos={[-1.45, 3.45, 0]} mat={MAT.dark} />
        <BoltsY x={-1.45} y={3.55} r={0.48} n={8} />
        <Cyl axis="y" r1={0.36} len={0.95} seg={36} pos={[-1.45, 3.95, 0]} mat={MAT.castIron} />
        <Cyl axis="y" r1={0.58} len={0.12} pos={[-1.45, 4.48, 0]} mat={MAT.dark} />
        <Cyl axis="y" r1={0.3} len={0.04} pos={[-1.45, 4.55, 0]} mat={MAT.dark} />
      </Part>

      <Part id="rodete" offset={[-0.55, 0, 0]} ctx={ctx} label={[-1.9, CY + 0.95, 0.35]}>
        <SpinX>
          <Cyl r1={0.82} len={0.09} pos={[-1.68, 0, 0]} mat={MAT.bronze} />
          {Array.from({ length: 6 }).map((_, i) => (
            <group key={i} position={[-1.92, 0, 0]} rotation={[(i / 6) * Math.PI * 2, 0, 0]}>
              <Blk size={[0.32, 0.55, 0.07]} pos={[0, 0.52, 0]} rot={[0, -0.5, 0]} mat={MAT.bronze} />
            </group>
          ))}
          <Cyl r1={0.23} len={0.55} pos={[-1.9, 0, 0]} mat={MAT.bronze} />
          <mesh position={[-2.16, 0, 0]} rotation={[0, HALF_PI, 0]}>
            <ringGeometry args={[0.52, 0.82, 48]} />
            <M {...MAT.bronze} side={THREE.DoubleSide} />
          </mesh>
          <Cyl r1={0.54} len={0.2} seg={36} open pos={[-2.2, 0, 0]} mat={MAT.bronze} />
        </SpinX>
      </Part>

      <Part id="eje" offset={[-0.55, 0, 0]} ctx={ctx} label={[-1.3, CY + 0.2, 0.1]}>
        <SpinX><Cyl r1={0.14} len={0.85} pos={[-1.3, 0, 0]} mat={MAT.steel} /></SpinX>
      </Part>

      <Part id="sello" offset={[-0.1, 0, 0]} ctx={ctx} label={[-1.15, CY + 0.62, 0]}>
        <Cyl r1={0.4} len={0.22} pos={[-1.28, CY, 0]} mat={MAT.dark} />
        <Cyl r1={0.29} len={0.3} pos={[-1.08, CY, 0]} mat={MAT.castIron} />
        <BoltsX x={-1.36} r={0.33} n={4} bolt={0.04} len={0.16} />
        <Cyl axis="y" r1={0.045} len={0.35} seg={10} pos={[-1.15, CY + 0.42, 0]} mat={MAT.steel} />
      </Part>

      <Part id="rodamiento" offset={[0.8, 0, 0]} ctx={ctx} label={[-0.32, CY + 0.85, 0.2]}>
        <Cyl r1={0.48} len={1.05} seg={40} pos={[-0.32, CY, 0]} mat={MAT.castIron} />
        <Cyl r1={0.53} len={0.08} pos={[-0.82, CY, 0]} mat={MAT.dark} />
        <Cyl r1={0.53} len={0.08} pos={[0.18, CY, 0]} mat={MAT.dark} />
        {[-0.66, -0.32, 0.02].map((fx) => <RingX key={fx} r={0.52} tube={0.045} pos={[fx, CY, 0]} mat={MAT.castIron} />)}
        <Blk size={[0.75, 0.95, 0.85]} pos={[-0.32, 0.82, 0]} mat={MAT.castIron} />
        <Blk size={[1.05, 0.12, 1.15]} pos={[-0.32, 0.4, 0]} mat={MAT.dark} />
        <Cyl axis="y" r1={0.09} len={0.18} seg={12} pos={[-0.32, CY + 0.55, 0]} mat={MAT.steel} />
        {/* copilla y visor de aceite */}
        <mesh position={[-0.32, CY + 0.72, 0]} scale={[1, 0.85, 1]}>
          <sphereGeometry args={[0.12, 18, 14]} />
          <M {...MAT.amber} />
        </mesh>
        <Cyl axis="z" r1={0.13} len={0.07} seg={24} pos={[-0.32, CY - 0.18, 0.47]} mat={MAT.amber} />
      </Part>

      <Part id="eje" offset={[1.35, 0, 0]} ctx={ctx}>
        <SpinX><Cyl r1={0.13} len={1.65} pos={[-0.175, 0, 0]} mat={MAT.steel} /></SpinX>
      </Part>

      <Part id="acople" offset={[1.35, 0, 0]} ctx={ctx} label={[0.83, CY + 0.62, 0.3]}>
        <SpinX>
          <Cyl r1={0.34} len={0.18} pos={[0.58, 0, 0]} mat={MAT.dark} />
          <Cyl r1={0.27} len={0.24} pos={[0.82, 0, 0]} mat={MAT.elastomer} />
        </SpinX>
      </Part>

      <Part id="guardia" offset={[0, 0.85, 0]} ctx={ctx} label={[0.83, CY + 0.55, -0.35]}>
        <mesh position={[0.83, CY, 0]} rotation={[0, 0, HALF_PI]}>
          <cylinderGeometry args={[0.52, 0.52, 1.3, 28, 1, true, 0, Math.PI]} />
          <M {...MAT.guard} />
        </mesh>
        {[0.32, 1.34].flatMap((lx) => [-1, 1].map((zs) => (
          <Blk key={`${lx}${zs}`} size={[0.08, 1.25, 0.08]} pos={[lx, 0.98, zs * 0.52]} mat={MAT.dark} />
        )))}
      </Part>

      <Part id="base" ctx={ctx} label={[-3.6, 0.35, 1.15]}>
        <Bancada length={5.3} cx={-1.55} pads={[-3.9, 0.7]} />
      </Part>
    </group>
  );
}

/* ================= Motor ACT-012 ================= */
export function Act012Model({ ctx }) {
  const fins = 28;
  return (
    <group>
      <Part id="acople" offset={[1.35, 0, 0]} ctx={ctx} label={[0.83, CY + 0.62, 0.3]}>
        <SpinX>
          <Cyl r1={0.27} len={0.24} pos={[0.82, 0, 0]} mat={MAT.elastomer} />
          <Cyl r1={0.34} len={0.18} pos={[1.08, 0, 0]} mat={MAT.dark} />
          {Array.from({ length: 6 }).map((_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return <Cyl key={i} r1={0.04} len={0.72} seg={10} pos={[0.83, Math.cos(a) * 0.24, Math.sin(a) * 0.24]} mat={MAT.steel} />;
          })}
        </SpinX>
      </Part>

      <Part id="motor" offset={[2.0, 0, 0]} ctx={ctx} label={[2.55, CY + 0.4, 1.02]}>
        <Cyl r1={0.92} len={2.15} seg={48} pos={[2.55, CY, 0]} mat={MAT.motor} />
        <Cyl r1={0.78} r2={0.88} len={0.35} seg={40} pos={[1.32, CY, 0]} mat={MAT.motorDark} />
        <Cyl r1={0.92} r2={0.72} len={0.4} seg={40} pos={[3.72, CY, 0]} mat={MAT.motorDark} />
        <RingX r={0.86} tube={0.07} pos={[1.48, CY, 0]} mat={MAT.motorDark} seg={44} />
        {Array.from({ length: fins }).map((_, i) => {
          const a = (i / fins) * Math.PI * 2;
          return <Blk key={i} size={[2.0, 0.13, 0.05]} pos={[2.55, CY + Math.cos(a) * 0.97, Math.sin(a) * 0.97]} rot={[a, 0, 0]} mat={MAT.motorDark} />;
        })}
        {[1.95, 3.15].flatMap((fx) => [-1, 1].map((zs) => (
          <group key={`${fx}${zs}`}>
            <Blk size={[0.3, 0.85, 0.18]} pos={[fx, 0.78, zs * 0.58]} mat={MAT.motorDark} />
            <Blk size={[0.52, 0.12, 0.36]} pos={[fx, 0.4, zs * 0.58]} mat={MAT.motorDark} />
          </group>
        )))}
        {/* cáncamo de izaje */}
        <Cyl axis="y" r1={0.05} len={0.2} seg={10} pos={[2.0, CY + 1.02, 0]} mat={MAT.dark} />
        <mesh position={[2.0, CY + 1.24, 0]}>
          <torusGeometry args={[0.16, 0.045, 10, 24]} />
          <M {...MAT.dark} />
        </mesh>
        {/* tapa del lado de accionamiento */}
        <Cyl r1={0.34} len={0.1} pos={[1.13, CY, 0]} mat={MAT.dark} />
        <RingX r={0.3} tube={0.045} pos={[1.07, CY, 0]} mat={MAT.steel} seg={36} />
        <Cyl r1={0.18} len={0.12} seg={24} pos={[1.05, CY, 0]} mat={MAT.dark} />
        {/* placa de características */}
        <Blk size={[1.15, 0.57, 0.02]} pos={[2.55, CY + 0.02, 1.06]} mat={MAT.dark} />
        <Blk size={[1.02, 0.44, 0.01]} pos={[2.55, CY + 0.02, 1.075]} mat={MAT.steel} />
      </Part>

      <Part id="eje" offset={[2.0, 0, 0]} ctx={ctx} label={[0.95, CY + 0.32, 0.1]}>
        <SpinX>
          <Blk size={[0.55, 0.07, 0.16]} pos={[0.88, 0.17, 0]} mat={MAT.dark} />
          <Cyl r1={0.16} len={1.1} pos={[1.25, 0, 0]} mat={MAT.steel} />
        </SpinX>
      </Part>

      <Part id="ventilador" offset={[2.0, 0, 0]} ctx={ctx}>
        <SpinX speed={4}>
          <Cyl r1={0.22} len={0.28} pos={[3.82, 0, 0]} mat={MAT.dark} />
          {Array.from({ length: 7 }).map((_, i) => (
            <group key={i} position={[3.82, 0, 0]} rotation={[(i / 7) * Math.PI * 2, 0, 0]}>
              <Blk size={[0.07, 0.62, 0.3]} pos={[0, 0.5, 0]} rot={[0, 0.55, 0]} mat={MAT.dark} />
            </group>
          ))}
        </SpinX>
      </Part>

      <Part id="ventilador" offset={[2.95, 0, 0]} ctx={ctx} label={[4.3, CY + 0.95, 0]}>
        <Cyl r1={0.99} len={0.62} seg={44} open pos={[4.0, CY, 0]} mat={MAT.motorDark} />
        <Cyl r1={0.99} len={0.08} seg={44} pos={[4.33, CY, 0]} mat={MAT.motorDark} />
        <BoltsX x={3.72} r={0.9} n={6} bolt={0.04} len={0.14} />
        {[0.3, 0.55, 0.8].map((r) => <RingX key={r} r={r} tube={0.035} pos={[4.39, CY, 0]} mat={MAT.dark} />)}
        {[0, 1, 2].map((i) => <Blk key={i} size={[0.045, 1.78, 0.07]} pos={[4.39, CY, 0]} rot={[(i / 3) * Math.PI, 0, 0]} mat={MAT.dark} />)}
        <Cyl r1={0.17} len={0.1} seg={20} pos={[4.4, CY, 0]} mat={MAT.dark} />
      </Part>

      <Part id="terminal" offset={[2.0, 0.75, 0]} ctx={ctx} label={[2.45, CY + 1.62, 0]}>
        <Blk size={[1.15, 0.5, 0.85]} pos={[2.45, CY + 1.18, 0]} mat={MAT.motorDark} />
        <Blk size={[1.27, 0.1, 0.97]} pos={[2.45, CY + 1.48, 0]} mat={MAT.dark} />
        {[-0.5, 0.5].flatMap((dx) => [-0.38, 0.38].map((dz) => (
          <Cyl key={`${dx}${dz}`} axis="y" r1={0.04} len={0.1} seg={6} pos={[2.45 + dx, CY + 1.56, dz]} mat={MAT.steel} />
        )))}
        <Cyl axis="z" r1={0.11} len={0.28} seg={16} pos={[2.45, CY + 1.05, 0.55]} mat={MAT.dark} />
        <Cable />
      </Part>

      <Part id="base" ctx={ctx} label={[3.9, 0.35, 1.15]}>
        <Bancada length={3.5} cx={2.75} pads={[1.3, 4.2]} />
      </Part>
    </group>
  );
}

const CABLE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(2.45, CY + 1.0, 0.68),
  new THREE.Vector3(2.45, 2.15, 0.9),
  new THREE.Vector3(2.45, 1.0, 0.95),
  new THREE.Vector3(2.45, 0.45, 0.72),
]);
function Cable() {
  return (
    <mesh>
      <tubeGeometry args={[CABLE, 24, 0.05, 10]} />
      <M {...MAT.dark} />
    </mesh>
  );
}

/* ================= Cajas (equipos sin modelo propio) ================= */
const KRAFT = { color: '#c8a47a', rough: 0.85, metal: 0 };
const KRAFT_DARK = { color: '#b48f63', rough: 0.85, metal: 0 };
const WOOD = { color: '#d2b48a', rough: 0.8, metal: 0 };
const WOOD_DARK = { color: '#b9976a', rough: 0.8, metal: 0 };
const PLASTIC = { color: '#8d97a3', rough: 0.55, metal: 0.05 };
const PLASTIC_DARK = { color: '#6f7984', rough: 0.55, metal: 0.05 };
const PAPER = { color: '#f7f8f9', rough: 0.9, metal: 0 };
const TAPE = { color: '#d9bb84', rough: 0.4, metal: 0 };
const STRAP = { color: '#43474e', rough: 0.4, metal: 0.5 };

// Estiba de madera común a las tres cajas
function Pallet({ w = 2.2, d = 1.6 }) {
  const top = [-1, -0.5, 0, 0.5, 1].map((k) => k * (d / 2 - 0.09));
  return (
    <>
      {top.map((z) => <Blk key={z} size={[w, 0.05, 0.16]} pos={[0, 0.27, z]} mat={WOOD} />)}
      {[-1, 0, 1].map((k) => (
        <group key={k}>
          <Blk size={[w, 0.1, 0.16]} pos={[0, 0.2, k * (d / 2 - 0.09)]} mat={WOOD_DARK} />
          {[-1, 0, 1].map((j) => <Blk key={j} size={[0.2, 0.12, 0.2]} pos={[j * (w / 2 - 0.12), 0.09, k * (d / 2 - 0.1)]} mat={WOOD_DARK} />)}
        </group>
      ))}
      {[-1, 0, 1].map((j) => <Blk key={j} size={[0.16, 0.05, d]} pos={[j * (w / 2 - 0.12), 0.025, 0]} mat={WOOD} />)}
    </>
  );
}

// Caja plástica apilable con tapa y nervios
export function BinModel({ ctx }) {
  const W = 1.9, D = 1.3, H = 1.05, y0 = 0.3;
  return (
    <group>
      <Part id="pallet" offset={[0, -0.45, 0]} ctx={ctx} label={[W / 2, 0.15, D / 2]}>
        <Pallet w={2.2} d={1.6} />
      </Part>
      <Part id="body" ctx={ctx} label={[-W / 2, y0 + H * 0.55, D / 2]}>
        <Blk size={[W, H, D]} pos={[0, y0 + H / 2, 0]} mat={PLASTIC} />
        <Blk size={[W + 0.06, 0.08, D + 0.06]} pos={[0, y0 + H - 0.04, 0]} mat={PLASTIC_DARK} />
        {[-0.6, -0.2, 0.2, 0.6].map((x) => <Blk key={x} size={[0.05, H * 0.8, D + 0.04]} pos={[x * W * 0.8, y0 + H * 0.45, 0]} mat={PLASTIC_DARK} />)}
        {[-1, 1].map((s) => <Blk key={s} size={[0.04, 0.12, 0.45]} pos={[s * (W / 2 + 0.01), y0 + H - 0.22, 0]} mat={STRAP} />)}
      </Part>
      <Part id="lid" offset={[0, 0.7, 0]} ctx={ctx} label={[0.3, y0 + H + 0.12, -D / 4]}>
        <Blk size={[W + 0.1, 0.07, D + 0.1]} pos={[0, y0 + H + 0.035, 0]} mat={PLASTIC_DARK} />
        <Blk size={[W * 0.7, 0.04, D * 0.6]} pos={[0, y0 + H + 0.09, 0]} mat={PLASTIC} />
      </Part>
      <Part id="label" offset={[0, 0, 0.45]} ctx={ctx} label={[0.4, y0 + H * 0.5, D / 2 + 0.02]}>
        <Blk size={[0.62, 0.36, 0.015]} pos={[0.4, y0 + H * 0.5, D / 2 + 0.03]} mat={PAPER} />
        {[0, 1, 2].map((i) => <Blk key={i} size={[0.44 - i * 0.1, 0.03, 0.005]} pos={[0.34 - i * 0.05, y0 + H * 0.5 + 0.09 - i * 0.08, D / 2 + 0.04]} mat={STRAP} />)}
      </Part>
    </group>
  );
}

// Caja de madera de tablas con flejes
export function CrateModel({ ctx }) {
  const W = 1.9, D = 1.35, H = 1.2, y0 = 0.3;
  const planks = 5;
  return (
    <group>
      <Part id="pallet" offset={[0, -0.45, 0]} ctx={ctx} label={[W / 2, 0.15, D / 2]}>
        <Pallet w={2.2} d={1.6} />
      </Part>
      <Part id="body" ctx={ctx} label={[-W / 2, y0 + H * 0.55, D / 2]}>
        <Blk size={[W - 0.04, H - 0.04, D - 0.04]} pos={[0, y0 + H / 2, 0]} mat={WOOD_DARK} />
        {Array.from({ length: planks }).map((_, i) => {
          const y = y0 + (i + 0.5) * (H / planks);
          return (
            <group key={i}>
              <Blk size={[W, H / planks - 0.03, 0.04]} pos={[0, y, D / 2]} mat={WOOD} />
              <Blk size={[W, H / planks - 0.03, 0.04]} pos={[0, y, -D / 2]} mat={WOOD} />
              <Blk size={[0.04, H / planks - 0.03, D]} pos={[W / 2, y, 0]} mat={WOOD} />
              <Blk size={[0.04, H / planks - 0.03, D]} pos={[-W / 2, y, 0]} mat={WOOD} />
            </group>
          );
        })}
        {/* listones de refuerzo */}
        {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
          <Blk key={`${sx}${sz}`} size={[0.12, H, 0.06]} pos={[sx * (W / 2 - 0.06), y0 + H / 2, sz * (D / 2 + 0.03)]} mat={WOOD_DARK} />
        )))}
        <Blk size={[W - 0.2, 0.1, 0.06]} pos={[0, y0 + H / 2, D / 2 + 0.03]} rot={[0, 0, Math.atan2(H - 0.2, W - 0.2)]} mat={WOOD_DARK} />
      </Part>
      <Part id="lid" offset={[0, 0.7, 0]} ctx={ctx} label={[0.2, y0 + H + 0.1, -D / 4]}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Blk key={i} size={[W + 0.04, 0.06, D / 4 - 0.03]} pos={[0, y0 + H + 0.03, (i - 1.5) * (D / 4)]} mat={WOOD} />
        ))}
        {[-1, 1].map((s) => <Blk key={s} size={[0.12, 0.05, D + 0.04]} pos={[s * (W / 2 - 0.2), y0 + H + 0.085, 0]} mat={WOOD_DARK} />)}
      </Part>
      <Part id="straps" offset={[0, 0.35, 0]} ctx={ctx} label={[-W / 4, y0 + H + 0.14, D / 2]}>
        {[-W / 4, W / 4].map((x) => (
          <group key={x}>
            <Blk size={[0.06, H + 0.14, D + 0.12]} pos={[x, y0 + H / 2 + 0.04, 0]} mat={STRAP} />
          </group>
        ))}
      </Part>
    </group>
  );
}

// Cajas de cartón de distintos tamaños sobre una estiba
const PARCELS = [
  { s: [0.95, 0.6, 0.7], p: [-0.5, 0, -0.33] },
  { s: [0.85, 0.6, 0.7], p: [0.5, 0, -0.33] },
  { s: [0.9, 0.5, 0.65], p: [-0.5, 0, 0.36] },
  { s: [0.8, 0.7, 0.62], p: [0.52, 0, 0.36] },
  { s: [0.8, 0.45, 0.6], p: [-0.35, 0.6, -0.28] },
  { s: [0.6, 0.4, 0.5], p: [0.4, 0.6, -0.25] },
  { s: [0.55, 0.35, 0.45], p: [0.05, 0.6, 0.35] },
];
export function ParcelModel({ ctx }) {
  const y0 = 0.3;
  const at = (b) => [b.p[0], y0 + b.p[1] + b.s[1] / 2, b.p[2]];
  return (
    <group>
      <Part id="pallet" offset={[0, -0.45, 0]} ctx={ctx} label={[1.1, 0.15, 0.8]}>
        <Pallet w={2.2} d={1.6} />
      </Part>
      <Part id="body" ctx={ctx} label={[-0.95, y0 + 0.4, 0.68]}>
        {PARCELS.map((b, i) => <Blk key={i} size={b.s} pos={at(b)} mat={i % 3 === 1 ? KRAFT_DARK : KRAFT} />)}
      </Part>
      <Part id="tape" offset={[0, 0.5, 0]} ctx={ctx} label={[0.4, y0 + 1.06, -0.25]}>
        {PARCELS.map((b, i) => {
          const [x, y, z] = at(b);
          return <Blk key={i} size={[b.s[0] + 0.01, 0.012, 0.11]} pos={[x, y + b.s[1] / 2 + 0.004, z]} mat={TAPE} />;
        })}
      </Part>
      <Part id="label" offset={[0, 0, 0.45]} ctx={ctx} label={[0.52, y0 + 0.42, 0.68]}>
        {[PARCELS[3], PARCELS[2]].map((b, i) => {
          const [x, y, z] = at(b);
          return (
            <group key={i}>
              <Blk size={[0.34, 0.22, 0.012]} pos={[x + 0.12, y + 0.04, z + b.s[2] / 2 + 0.006]} mat={PAPER} />
              <Blk size={[0.22, 0.05, 0.004]} pos={[x + 0.1, y + 0.08, z + b.s[2] / 2 + 0.013]} mat={STRAP} />
            </group>
          );
        })}
      </Part>
    </group>
  );
}
