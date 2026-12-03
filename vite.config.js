import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { serviceWorker } from './scripts/vite-plugin-service-worker.js'

// https://vite.dev/config/
// Local development: run `netlify dev` (http://localhost:8888). It starts Vite
// and serves the Netlify Functions on the same origin.
// The proxy below only matters if you run `npm run dev` on its own next to
// `netlify functions:serve` (which listens on port 9999).
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker({ publicFiles: ['/braintube.svg', '/manifest.webmanifest'] })],
  build: {
    rollupOptions: {
      output: {
        // Libraries in their own long-lived chunks: a deploy that only changes
        // the app re-downloads ~25 KB (gzip) instead of the whole bundle.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react';
          if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
          if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id)) return 'vendor-motion';
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      '/.netlify/functions': {
        target: 'http://localhost:9999',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
