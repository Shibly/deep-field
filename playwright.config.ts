import { defineConfig } from '@playwright/test'

const gpu = ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]

/** One project per rendering backend. Three pages at once is as many as one laptop GPU times fairly. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4199', viewport: { width: 1440, height: 900 }, launchOptions: { args: gpu }, channel: 'chromium' },
  projects: [
    { name: 'webgpu', metadata: { query: '' } },
    { name: 'webgl2', metadata: { query: '?renderer=webgl' } },
  ],
  webServer: { command: 'npx vite build --logLevel error && npx vite preview --port 4199 --strictPort', url: 'http://localhost:4199', reuseExistingServer: !process.env.CI, timeout: 60_000 },
})
