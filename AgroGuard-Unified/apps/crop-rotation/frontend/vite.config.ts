import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Embedded in AgroGuard: served at /rotation/ (AgroGuard's dev server proxies /rotation to this port).
// The FastAPI backend (port 8020) is optional: the app falls back to snapshot.json.
export default defineConfig({
  base: '/rotation/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/rotation/api': {
        target: 'http://127.0.0.1:8020',
        rewrite: (p) => p.replace(/^\/rotation/, ''),
      },
    },
  },
})
