import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

const buildId = execSync('git rev-parse --short HEAD').toString().trim()
const buildDate = new Date().toISOString().slice(0, 10)
const packageVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string }).version

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageVersion || '0.7.1'),
    __BUILD_ID__: JSON.stringify(buildId),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  plugins: [
    react(),
    tailwindcss(),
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
