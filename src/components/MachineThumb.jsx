import { MACHINE_TYPES } from '../three/types';

/* Miniatura de máquina para el cajón y la bandeja: imagen sin fondo renderizada del modelo 3D
   (public/thumbs, generada con /render-thumbs.html) en lugar de un visor WebGL por equipo.
   La pieza en riesgo se tiñe con su máscara, igual que en el 3D (crítico < 45, alerta < 70). */
const BASE = `${import.meta.env.BASE_URL}thumbs/`;
const stateOf = (h) => (h == null ? null : h < 45 ? 'crit' : h < 70 ? 'warn' : null);

export default function MachineThumb({ type, health = {}, className = '' }) {
  const t = MACHINE_TYPES[type] ? type : 'pump';
  const tints = Object.entries(health).map(([part, h]) => [part, stateOf(h)]).filter(([, st]) => st);
  return (
    <div className={`thumb ${className}`}>
      <img src={`${BASE}${t}.webp`} alt="" draggable={false} decoding="async" />
      {tints.map(([part, st]) => {
        const url = `url(${BASE}${t}-${part}.webp)`;
        return <i key={part} className={`thumb-tint ${st}`} style={{ WebkitMaskImage: url, maskImage: url }} />;
      })}
    </div>
  );
}
