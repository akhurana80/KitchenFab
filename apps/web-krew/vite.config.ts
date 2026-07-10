import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    allowedHosts: true,
    proxy: {
      // Proxy target uses PROXY_API_TARGET (not VITE_-prefixed, so it is NOT
      // baked into the client bundle). The browser must call same-origin /api
      // — with VITE_API_BASE_URL empty — so requests go through this proxy and
      // never hit a device-local `localhost` or trip cross-origin from a tunnel.
      '/api': {
        target: process.env.PROXY_API_TARGET || process.env.VITE_API_BASE_URL || 'http://localhost:8081',
        changeOrigin: true,
      },
      '/socket.io': {
        target: process.env.PROXY_API_TARGET || process.env.VITE_API_BASE_URL || 'http://localhost:8081',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
