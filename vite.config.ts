import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const at = (path: string) => new URL(path, import.meta.url)
const stamp = (files: URL[]) => files.reduce((h, f) => h.update(readFileSync(f)), createHash('sha256')).digest('hex').slice(0, 12)

/** Fingerprints that tell the browser's own copy of the data when it is out of date. See src/data/vault.ts. */
function stamps(): Record<string, string> {
  const data = readdirSync(at('public/data')).map((f) => [f, stamp([at(`public/data/${f}`)])])
  const finder = readdirSync(at('src/ephemeris')).filter((f) => f.endsWith('.ts')).sort().map((f) => at(`src/ephemeris/${f}`))
  return { ...Object.fromEntries(data), events: stamp(finder) }
}

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), tailwindcss()],
  define: { __STAMPS__: JSON.stringify(command === 'build' && !isPreview ? stamps() : {}) },
  build: {
    target: 'es2023', chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // The libraries change far less often than the app, so returning visitors keep them.
        codeSplitting: { groups: [
          { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 2 },
          { name: 'libraries', test: /node_modules[\\/]/, priority: 1 },
        ] },
      },
    },
  },
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
}))
