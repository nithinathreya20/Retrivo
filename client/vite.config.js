import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The /api proxy keeps the browser on one origin (localhost:5173), so the
// HTTP-only auth cookie can be SameSite=Lax (KNOWN_LIMITATIONS L-11).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000',
        changeOrigin: false,
      },
    },
  },
});
