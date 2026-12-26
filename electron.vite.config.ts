import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = resolve(import.meta.dirname, 'src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared } },
    build: {
      // The installer carries no readable source: minified, and without source maps.
      minify: true,
      sourcemap: false,
      rollupOptions: {
        // `index.js` is the bootstrap, `app.js` the app: the first can recover from the second.
        input: {
          index: resolve(import.meta.dirname, 'src/main/bootstrap.ts'),
          app: resolve(import.meta.dirname, 'src/main/index.ts'),
        },
        output: { entryFileNames: '[name].js' },
      },
    },
  },
  preload: {
    resolve: { alias: { '@shared': shared } },
    build: {
      minify: true,
      sourcemap: false,
      rollupOptions: {
        input: resolve(import.meta.dirname, 'src/preload/index.ts'),
        // A sandboxed preload must be a single CommonJS file.
        output: { format: 'cjs', entryFileNames: 'index.cjs' },
      },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, 'src/renderer'),
    resolve: {
      alias: { '@shared': shared, '@': resolve(import.meta.dirname, 'src/renderer') },
    },
    plugins: [react(), tailwindcss()],
    worker: { format: 'es' },
    build: {
      // Inlined data: assets would be blocked by the production CSP (font-src 'self').
      assetsInlineLimit: 0,
      // electron-vite leaves the renderer unminified by default; this also covers the workers.
      minify: true,
      sourcemap: false,
      rollupOptions: { input: resolve(import.meta.dirname, 'src/renderer/index.html') },
    },
  },
})
