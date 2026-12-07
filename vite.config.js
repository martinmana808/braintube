import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { serviceWorker } from './scripts/vite-plugin-service-worker.js'

// https://vite.dev/config/
// Local development with the server functions: run `vercel dev`
// (http://localhost:3000). It starts Vite and serves /api/* on the same origin.
// `npm run dev` alone runs only the app.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker({ publicFiles: ['/braintube.svg'] })],
  build: {
    rollupOptions: {
      output: {
        // Libraries in their own long-lived chunks: a deploy that only changes
        // the app re-downloads ~25 KB (gzip) instead of the whole bundle.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react';
          if (/node_modules\/(better-auth|@better-auth|@better-fetch|better-call|nanostores|zod|jose|defu)\//.test(id)) return 'vendor-auth';
          if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id)) return 'vendor-motion';
          return undefined;
        },
      },
    },
  },
})
