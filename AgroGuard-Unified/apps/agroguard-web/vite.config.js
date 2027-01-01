import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { farmSimulationMockApi, farmSimulationProxy } from './vite.farm-simulation.js'

// AgroGuard runs as two backend services:
//   - AgroGuard API (crop suggestion, sensors, chat, ...)      :8000
//   - Plant disease detection service (5-group classifier)    :8001
// Override either target with AGROGUARD_API_TARGET / AGROGUARD_DISEASE_API_TARGET.
// The Farm Simulation feature also talks to the AgriQill backend on :8010
// (AGRIQUILL_API_TARGET) — see vite.farm-simulation.js.
const API_TARGET = process.env.AGROGUARD_API_TARGET || 'http://localhost:8000'
const DISEASE_API_TARGET = process.env.AGROGUARD_DISEASE_API_TARGET || 'http://localhost:8001'
// Crop Rotation (Garvesty, apps/crop-rotation) runs its own Vite server; /rotation/ is shown in a frame.
const CROP_ROTATION_TARGET = process.env.CROP_ROTATION_WEB_TARGET || 'http://localhost:5174'
const cropRotationProxy = { '/rotation': { target: CROP_ROTATION_TARGET, changeOrigin: true, ws: true } }

function fieldShell() {
  return {
    name: 'farm-field-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = new Set()
      const collect = chunk => {
        if (!chunk || chunk.type !== 'chunk' || files.has('/' + chunk.fileName)) return
        files.add('/' + chunk.fileName)
        for (const css of chunk.viteMetadata?.importedCss ?? []) files.add('/' + css)
        for (const dep of chunk.imports) collect(bundle[dep])
      }
      const chunks = Object.values(bundle).filter(item => item.type === 'chunk')
      const entry = chunks.find(chunk => chunk.isEntry && chunk.name === 'farmsim')
      const field = chunks.find(chunk => chunk.facadeModuleId?.endsWith('/field/FieldApp.tsx'))
      if (!entry || !field) throw new Error('Missing field shell entry')
      collect(entry)
      collect(field)
      const worker = readFileSync(resolve(import.meta.dirname, 'farmsim/field-worker.js'), 'utf8')
      const index = readFileSync(resolve(import.meta.dirname, 'farmsim/index.html'), 'utf8')
      const version = createHash('sha256').update([...files].join('|') + worker + index).digest('hex')
      this.emitFile({
        type: 'asset',
        fileName: 'farmsim/sw.js',
        source: 'const shell = ' + JSON.stringify({version, files: [...files]}) + ';\n' + worker,
      })
    },
  }
}

export default {
  plugins: [react(), farmSimulationMockApi(), fieldShell()],
  server: {
    proxy: {
      // Farm Simulation rules first: they are more specific than '/api'.
      ...farmSimulationProxy(API_TARGET, DISEASE_API_TARGET),
      ...cropRotationProxy,
      // More specific prefix first: disease detection goes to the 8001 service.
      '/api/v1/ml': { target: DISEASE_API_TARGET, changeOrigin: true },
      '/api': { target: API_TARGET, changeOrigin: true },
    },
  },
  preview: {
    proxy: {
      ...farmSimulationProxy(API_TARGET, DISEASE_API_TARGET),
      ...cropRotationProxy,
      '/api/v1/ml': { target: DISEASE_API_TARGET, changeOrigin: true },
      '/api': { target: API_TARGET, changeOrigin: true },
    },
  },
  build: {
    // Two pages in one app: AgroGuard itself, and the Farm Simulation page that
    // the /farm-simulation route shows inside the dashboard.
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        farmsim: resolve(import.meta.dirname, 'farmsim/index.html'),
      },
    },
    // The Farm Simulation page carries three.js and React Three Fiber in its own
    // ~1.8 MB chunk; AgroGuard's pages never load it.
    chunkSizeWarningLimit: 2000,
  },
  worker: {
    format: 'es',
  },
}
