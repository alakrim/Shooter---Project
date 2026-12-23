import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  build: { rollupOptions: { output: { manualChunks: { renderer: ['three'] } } } },
})
