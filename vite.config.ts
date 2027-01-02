import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        // Leave Vite's shared import helper in the entry. Putting it in Pixi
        // would make the studio logo wait for the entire battle renderer.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return;
          if (id.includes('/lucide-react/')) return 'icons';
          if (/\/node_modules\/(qrcode|jsqr|dijkstrajs)\//.test(id)) return 'qr-vendor';
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
          return 'game-vendor';
        },
      },
    },
  },
});
