<div align="center">

# Estuario · Gestión de activos y repuestos

**Interfaz web de RDOP para la Refinería de Cartagena (reto de bodegas y materiales de Ecopetrol)**

Planta en 3D, despiece por equipo, inventario con compras sugeridas, proveedores, resultados P0/P1/P2 y una capa en vivo que se controla desde el teléfono o una ESP32.

`React 18` · `Vite 5` · `Three.js / react-three-fiber` · `Recharts` · `Backend Rust (RDOP)`

<img src="docs/capturas/planta.webp" alt="Vista de planta con el carrusel 3D y la bandeja de equipos" width="900" />

</div>

---

## Contenido

- [Qué hace](#qué-hace)
- [Capturas](#capturas)
- [Puesta en marcha](#puesta-en-marcha)
- [Despliegue](#despliegue)
- [Modelos 3D](#modelos-3d)
- [Capa en vivo: teléfono y ESP32](#capa-en-vivo-teléfono-y-esp32)
- [Arquitectura](#arquitectura)
- [Atajos de teclado](#atajos-de-teclado)
- [Reglas de datos](#reglas-de-datos)
- [Créditos y licencias](#créditos-y-licencias)

---

## Qué hace

| Sección | Para qué sirve |
|---|---|
| **Planta** | Carrusel 3D de los equipos de cada grupo de criticidad (A, B y C/D/E), ordenado por riesgo de repuesto. Botón de prioridades con alarma y bandeja con todos los equipos |
| **Máquina** | Despiece con etiquetas por pieza, la pieza ligada al repuesto resaltada según su riesgo, ficha completa (repuesto, s/S, reposición, proveedor, mantenimiento) y cascada hipotética |
| **Inventario** | Los 100 materiales con filtros inteligentes (Pedir ya, Riesgo A/B, Revisar OC, Exceso…), selección múltiple para pedidos, pronóstico q10–q90 y exportación CSV |
| **Registro** | 143 planes de mantenimiento y 411 órdenes de compra con su línea de tiempo |
| **Resultados** | Cuatro pestañas: resumen ejecutivo, comparación de políticas P0/P1/P2, oportunidades y compras, y validación del modelo |
| **Proveedores** | Puntuación, plazos P50/P90, cumplimiento y precio frente a catálogo de PV-01 a PV-12 |
| **Control** (`#/control`) | Mando para el teléfono: dañar, reparar y reiniciar equipos en la simulación en vivo |

Todas las cifras vienen del backend RDOP, que las calcula a partir del Excel del reto. La interfaz **no inventa datos**: lo que falta se muestra como «No disponible» o «Sin telemetría».

---

## Capturas

<table>
  <tr>
    <td width="50%"><img src="docs/capturas/despiece.webp" alt="Despiece de la bomba ACT-014" /><br /><sub><b>Máquina:</b> despiece fiel de la bomba ACT-014 con la ficha del repuesto</sub></td>
    <td width="50%"><img src="docs/capturas/resultados.webp" alt="Resultados" /><br /><sub><b>Resultados:</b> capital, servicio A/B, rupturas y eficiencia del modelo</sub></td>
  </tr>
  <tr>
    <td><img src="docs/capturas/inventario.webp" alt="Inventario" /><br /><sub><b>Inventario:</b> stock frente a s/S, lead time y acción sugerida por P2</sub></td>
    <td><img src="docs/capturas/proveedores.webp" alt="Proveedores" /><br /><sub><b>Proveedores:</b> puntuación, plazos y cumplimiento</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/capturas/control.webp" alt="Mando del teléfono" width="260" /><br /><sub><b>Control:</b> mando de simulación para el teléfono</sub></p>

---

## Puesta en marcha

### Requisitos

- **Node.js 20+**
- **Backend RDOP** corriendo en `http://localhost:8000` (repo [`estuario_hackaton_econova`](https://github.com/GreisonCastilla/estuario_hackaton_econova)). Sin él, la app muestra una pantalla de conexión y no pinta cifras.

### Pasos

```bash
npm install
npm run dev          # http://localhost:5173
```

Vite redirige `/api` y `/health` al backend (`127.0.0.1:8000`). Para apuntar a otro backend en desarrollo, define `RDOP_BACKEND` en `.env.local`.

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo, accesible desde la red local (para el teléfono) |
| `npm run build` | Compilación de producción en `dist/` |
| `npm run preview` | Sirve `dist/` con el mismo proxy |

### Variables de entorno

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_API_BASE` | Producción (Vercel) | URL del backend, p. ej. `https://rdop-backend.onrender.com`. Vacía = mismo origen (`/api`) |
| `RDOP_BACKEND` | Desarrollo | Destino del proxy de Vite (por defecto `http://127.0.0.1:8000`) |

> **¿`npm install` se queda colgado?** En redes con IPv6 defectuoso, fuerza IPv4 antes de instalar: `$env:NODE_OPTIONS = "--dns-result-order=ipv4first"` (PowerShell).

---

## Despliegue

Frontend en **Vercel**, backend en **Render**. La guía completa, paso a paso, con verificación y solución de problemas está en **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**.

En resumen:

1. Publica la corrida de resultados del backend como release de GitHub.
2. Crea el servicio en Render con el blueprint `render.yaml` del backend y la variable `RESULTS_URL`.
3. Importa este repositorio en Vercel con `VITE_API_BASE=https://<backend>.onrender.com`.
4. Pon el dominio de Vercel en `CORS_ORIGINS` del backend.

`vercel.json` ya trae la configuración de build y la caché de los archivos estáticos.

---

## Modelos 3D

Todos los modelos son procedurales (código, sin archivos `.glb`) y comparten un único contexto WebGL.

| Equipo | Modelo | Piezas |
|---|---|---|
| **ACT-014** (bomba) | Fiel: bomba centrífuga end-suction DN80 × DN50 | Succión, carcasa voluta, descarga, rodete, eje, sello, rodamiento, acople, protección y bancada |
| **ACT-012** (motor) | Fiel: motor trifásico TEFC | Motor, eje con chaveta, medio acople, ventilador, caja de terminales y bancada |
| **Resto de equipos** | Caja de almacenamiento: plástica, de madera o cajas de paquetería en estiba | Caja del repuesto, tapa o cinta, etiqueta o flejes, estiba |

- **Cajas al azar pero estables:** el tipo de caja se elige con un hash del código del equipo, así cada equipo conserva siempre la misma.
- **La pieza ligada al repuesto se pinta según el riesgo:** naranja si hay que pedir, rojo si hay riesgo de ruptura.
- **Despiece y etiquetas:** el despiece se controla con el deslizador vertical y cada pieza lleva su etiqueta con línea guía.
- **Miniaturas:** la bandeja y el cajón usan imágenes sin fondo (`public/thumbs/`) en vez de un visor 3D por equipo. Se regeneran abriendo `/render-thumbs.html` con el servidor de desarrollo.

Código: `src/three/ActModels.jsx` (modelos fieles y cajas), `src/three/Models.jsx` (visor, encuadre y etiquetas), `src/three/kit.jsx` (piezas básicas) y `src/three/types.js` (piezas de cada modelo).

---

## Capa en vivo: teléfono y ESP32

El backend mantiene en memoria una **simulación** de salud y paradas (rotulada SIMULACIÓN, no altera P0/P1/P2):

- **Teléfono:** abre `http://<IP-del-PC>:5173/#/control` (o el dominio de Vercel) para parar o reparar equipos. La planta se actualiza en menos de un segundo.
- **ESP32 con motores (SparkFun TB6612FNG):** [`notas/esp32_motores/esp32_motores.ino`](notas/esp32_motores/esp32_motores.ino). Conexiones:

  | TB6612FNG | ESP32 | | TB6612FNG | ESP32 |
  |---|---|---|---|---|
  | PWMA | GPIO21 | | PWMB | GPIO4 |
  | AIN1 | GPIO18 | | BIN1 | GPIO17 |
  | AIN2 | GPIO19 | | BIN2 | GPIO16 |
  | STBY | GPIO5 | | VCC / VM / GND | 3V3 / batería / común |

  - Los motores giran al encender.
  - Se conecta a la red `TECNOSPARK` (abierta) y envía un latido cada 2 s.
  - Si el latido falta 6 s, el equipo se para.
  - El botón BOOT simula un daño.

- **Versión sin motores:** [`notas/esp32_heartbeat/esp32_heartbeat.ino`](notas/esp32_heartbeat/esp32_heartbeat.ino).

---

## Arquitectura

```
src/
├── main.jsx            Arranque: descarga los datos del backend y muestra la pantalla de carga
├── App.jsx             Cabecera, menú, rutas con hash (#/planta, #/maquina/ACT-007…), alarma
├── data.js             Adaptador: respuestas del backend → equipos, materiales, proveedores, planes
├── api/                Cliente HTTP, caché, hooks y capa en vivo (consulta larga)
├── pages/              Planta, Máquina, Inventario, Registro, Resultados, Proveedores, Control
├── components/         Ficha de máquina, miniaturas, gráficas, fichas explicativas, mapa, carga
├── three/              Modelos 3D, visor y piezas
└── tools/              Generador de miniaturas (solo desarrollo)
```

- **Un solo canvas WebGL** para toda la página (drei `View`); el cajón usa imágenes.
- **Encuadre automático:** la cámara se ajusta cada fotograma a la caja envolvente del modelo, incluido el despiece, para que nunca se corte.
- **Bloques separados** en la compilación: `vendor-3d`, `vendor-charts` y `vendor-react` se guardan en caché entre despliegues.

---

## Atajos de teclado

| Tecla | Acción |
|---|---|
| `Ctrl K` o `/` | Búsqueda de equipos, materiales, proveedores y planes |
| `1` … `6` | Planta, Máquina, Inventario, Registro, Resultados, Proveedores |
| `←` `→` | Cambiar de equipo en la planta |
| `Enter` | Abrir el despiece del equipo central |
| `I` | Mostrar u ocultar la ficha |
| `Esc` | Cerrar paneles o salir del despiece |

---

## Reglas de datos

Heredadas del backend RDOP:

- **Cada cifra lleva su etiqueta:** `OBSERVADO`, `CALCULADO`, `PREDICCIÓN`, `SIMULACIÓN` o `HIPOTÉTICO`.
- **Los valores nulos nunca se pintan como 0.**
- **Moneda COP.** Fecha de corte: 30/11/2026, con recomendaciones al 01/12/2026.
- **Lo que el Excel no trae** (telemetría, ubicación de proveedores, horas de paro) se dice así, o se marca como supuesto `HIPOTÉTICO`.

Notas de diseño e integración en [`notas/`](notas/).

---

## Créditos y licencias

- **Modelos 3D de la bomba ACT-014 y el motor ACT-012:** adaptados de [farid15berrio10-a11y/demo-de-fary](https://github.com/farid15berrio10-a11y/demo-de-fary/commit/23aaed79f85171553fb25e5968a661684f0b3909), con licencia MIT. Copia de la licencia en [`public/model-3d-LICENSE.txt`](public/model-3d-LICENSE.txt).
- **Datos:** Excel sintético del reto de bodegas de Ecopetrol, procesado por el backend RDOP.
