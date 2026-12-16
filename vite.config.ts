import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

const buildId = execSync('git rev-parse --short HEAD').toString().trim()
const buildDate = new Date().toISOString().slice(0, 10)
const packageVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string }).version

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageVersion || '0.23.0'),
    __BUILD_ID__: JSON.stringify(buildId),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      // Mete en dist/sw.js el id del build y la lista de ficheros que hay que guardar para abrir sin red.
      // Así sw.js cambia en cada despliegue y el navegador instala el nuevo service worker.
      name: 'films-sw-precache',
      apply: 'build',
      writeBundle(options, bundle) {
        const dir = options.dir || resolve('dist')
        const file = resolve(dir, 'sw.js')
        if (!existsSync(file)) return
        const assets = Object.keys(bundle)
          .filter((name) => name.startsWith('assets/'))
          .filter((name) => !name.endsWith('.woff2') || /-latin-wght-/.test(name))
          .map((name) => `/${name}`)
          .sort()
        const precache = ['/', '/manifest.webmanifest', '/favicon.svg', '/tmdb.svg', '/icons/icon-192.png', ...assets]
        const source = readFileSync(file, 'utf8')
        const next = source
          .replace("const BUILD_ID = 'dev'", `const BUILD_ID = ${JSON.stringify(buildId)}`)
          .replace('const PRECACHE = []', `const PRECACHE = ${JSON.stringify(precache)}`)
        if (next === source) throw new Error('films-sw-precache: no encuentro BUILD_ID/PRECACHE en public/sw.js')
        writeFileSync(file, next)
      },
    },
    {
      name: 'films-version-json',
      writeBundle(options) {
        const dir = options.dir || resolve('dist')
        writeFileSync(
          resolve(dir, 'version.json'),
          `${JSON.stringify({ version: packageVersion || '0.0.0', buildId, buildDate }, null, 2)}\n`,
        )
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
