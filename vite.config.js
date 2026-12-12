import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// /api y /health van al backend RDOP (Rust). 127.0.0.1 evita la espera de IPv6 de "localhost" en Windows.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.RDOP_BACKEND ?? 'http://127.0.0.1:8000';
  return {
    plugins: [react()],
    server: {
      port: 5173,
      host: true,   // accesible desde el teléfono en la red local: http://<ip-del-pc>:5173/#/control
      open: true,
      proxy: { '/api': { target, changeOrigin: true }, '/health': { target, changeOrigin: true } },
    },
    build: {
      // Librerías grandes en bloques propios: cambian poco y el navegador las conserva entre despliegues
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/[\\/](three|three-stdlib|@react-three|troika-[^\\/]+|camera-controls|maath)[\\/]/.test(id)) return 'vendor-3d';
            if (/[\\/](recharts|d3-[^\\/]+|victory-vendor|decimal\.js-light|es-toolkit)[\\/]/.test(id)) return 'vendor-charts';
            if (/[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
            return undefined;
          },
        },
      },
      chunkSizeWarningLimit: 1200,
    },
    preview: { proxy: { '/api': { target, changeOrigin: true }, '/health': { target, changeOrigin: true } } },
  };
});
