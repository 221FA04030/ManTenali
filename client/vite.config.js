import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API is proxied so the session cookie is same-origin.
// API_PROXY_TARGET (dev-only, never sent to the browser) overrides the default API address.
const apiTarget = process.env.API_PROXY_TARGET || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  build: {
    // Photos stay separate files, loaded only when shown: inlining small thumbnails (240 px) would
    // put them all into the JavaScript every page downloads (lib/photos.js imports every photo URL).
    assetsInlineLimit: (file) => (/\.(webp|avif|jpe?g|png)$/.test(file) ? false : undefined),
    rollupOptions: {
      output: {
        // One file for the icons instead of one tiny file per icon: fewer requests before Home can show.
        manualChunks: (id) => (id.includes('node_modules/lucide-react') ? 'icons' : undefined),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  preview: {
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    // Screens load lazily; under a full parallel run on a slower machine they can take over 1 s.
    testTimeout: 15_000,
  },
});
