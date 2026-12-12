# Gestión de activos industriales — frontend

Prototipo de interfaz para mantenimiento predictivo: vista de planta con máquinas en 3D, despiece con salud por pieza, cascada de impacto, inventario de repuestos, registro de mantenimiento y dashboards con pronóstico de demanda.

Los datos son de demostración (`src/data.js`).

## Requisitos

- Node.js 20 o superior

## Puesta en marcha

```bash
npm install
npm run dev
```

Abre http://localhost:5173.

Si `npm install` se queda colgado, puede deberse a una red con IPv6 defectuoso. Fuerza IPv4 antes de instalar:

```powershell
$env:NODE_OPTIONS = "--dns-result-order=ipv4first"
```

## Tecnologías

- React 18 + Vite
- Three.js con @react-three/fiber y drei (modelos procedurales, un único canvas WebGL)
- Recharts (gráficas)
- Pronóstico: suavizado exponencial de Holt con intervalos de predicción (`src/forecast.js`)

## Atajos

- `Ctrl K` o `/`: búsqueda
- `1`–`5`: secciones
- `←` `→`: cambiar de máquina en la planta
- `I`: ficha de la máquina
- `Esc`: salir del despiece
