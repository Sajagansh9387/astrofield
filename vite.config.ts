import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const env = process.env

// Build metadata baked into every bundle. CI sets BUILD_NUMBER/GITHUB_REPOSITORY so the
// running bundle knows exactly which build it is and where to look for updates.
const buildNumber = Number(env.VITE_BUILD_NUMBER ?? env.BUILD_NUMBER ?? 0) || 0
const repo = env.VITE_GITHUB_REPO ?? env.GITHUB_REPOSITORY ?? 'your-github-user/astrofield'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_NUMBER__: JSON.stringify(buildNumber),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __GITHUB_REPO__: JSON.stringify(repo),
    __COMMIT_SHA__: JSON.stringify((env.VITE_COMMIT_SHA ?? env.GITHUB_SHA ?? 'local').slice(0, 7)),
  },
  // The event engine runs in a module worker (src/services/events.worker.ts).
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
})
