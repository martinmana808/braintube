import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
// Local development: run `netlify dev` (http://localhost:8888). It starts Vite
// and serves the Netlify Functions on the same origin.
// The proxy below only matters if you run `npm run dev` on its own next to
// `netlify functions:serve` (which listens on port 9999).
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
