/* Herramienta de desarrollo: renderiza los modelos 3D a imágenes sin fondo para el cajón de máquinas.
   Abrir /render-thumbs.html con el servidor de Vite; al terminar deja window.__THUMBS = { nombre: dataURL }.
   Por modelo: «tipo.webp» (vista completa con sombra) y «tipo-pieza.webp» (máscara de la pieza visible,
   blanco opaco sobre transparente) para teñirla por CSS según el estado. Misma cámara en todas. */
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MachineScene } from '../three/Models';
import { MACHINE_TYPES } from '../three/types';

const W = 640;
const H = 360;
const JOBS = Object.entries(MACHINE_TYPES).flatMap(([type, t]) => [
  { name: type, type, mask: null },
  ...t.parts.map((p) => ({ name: `${type}-${p.id}`, type, mask: p.id })),
]);

function Capture({ onDone }) {
  const { gl } = useThree();
  const n = useRef(0);
  const t0 = useRef(null);
  useFrame(({ clock }) => {
    if (onDone.done) return;
    if (t0.current == null) t0.current = clock.elapsedTime;
    n.current += 1;
    // la entrada del modelo dura ~0,6 s y la sombra se acumula en 60 fotogramas
    if (n.current >= 75 && clock.elapsedTime - t0.current >= 1.2) {
      onDone.done = true;
      onDone(gl.domElement.toDataURL('image/png'));
    }
  });
  return null;
}

async function toMask(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const a = (px[i] * px[i + 3]) / 255;   // blanco = pieza visible; negro = tapada por otra pieza
    px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = a;
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/webp', 0.9);
}

async function toWebp(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return c.toDataURL('image/webp', 0.92);
}

function App() {
  const [i, setI] = useState(0);
  const job = JOBS[i];
  if (!job) return <p>Listo: {JOBS.length} imágenes</p>;
  const done = async (url) => {
    window.__THUMBS = window.__THUMBS ?? {};
    window.__THUMBS[job.name] = job.mask ? await toMask(url) : await toWebp(url);
    if (i + 1 >= JOBS.length) window.__THUMBS_DONE = true;
    setI(i + 1);
  };
  return (
    <div style={{ width: W, height: H }}>
      <Canvas key={job.name} dpr={1} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} style={{ width: W, height: H }}>
        <MachineScene type={job.type} id={job.name} mask={job.mask} margin={1.04} liveShadow={false} />
        <Capture onDone={done} />
      </Canvas>
      <p>{i + 1} / {JOBS.length}: {job.name}</p>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
