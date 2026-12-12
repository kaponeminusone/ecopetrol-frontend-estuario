import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { boot } from './api/store';
import './styles.css';

// App se importa después del arranque: data.js lee los datos ya descargados de la API
const App = lazy(() => import('./App'));
// #/control es el mando del teléfono: se carga solo, sin 3D ni pantalla de entrada
const Control = lazy(() => import('./pages/Control'));
const isControl = () => window.location.hash.startsWith('#/control');

function BootScreen({ error, onRetry }) {
  if (!error) return <div className="boot" aria-busy="true"><span className="boot-dot" />Conectando con el análisis…</div>;
  const notRun = error.status === 503;
  return (
    <div className="boot err" role="alert">
      <h1 className="t-title">{notRun ? 'El análisis aún no se ha ejecutado' : 'No se puede conectar con el backend'}</h1>
      <p className="t-sub">
        {notRun
          ? 'El backend está en marcha pero no encontró resultados. Ejecuta el pipeline (scripts\\backend-pipeline.ps1) y vuelve a intentarlo.'
          : `${error.message}. Arranca el backend (scripts\\backend-start.ps1) en el puerto 8000 y vuelve a intentarlo.`}
      </p>
      <p className="t-label">No se muestran cifras sin el backend: la aplicación no inventa datos.</p>
      <button className="btn green" onClick={onRetry}>Reintentar</button>
    </div>
  );
}

function Root() {
  const [state, setState] = useState({ ready: false, error: null });
  const start = useCallback(() => {
    setState({ ready: false, error: null });
    boot().then(() => setState({ ready: true, error: null }), (error) => setState({ ready: false, error }));
  }, []);
  const [control, setControl] = useState(isControl);
  useEffect(() => { start(); }, [start]);
  useEffect(() => {
    const onHash = () => setControl(isControl());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (!state.ready) return <BootScreen error={state.error} onRetry={start} />;
  return <Suspense fallback={<BootScreen />}>{control ? <Control /> : <App />}</Suspense>;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
