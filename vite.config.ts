import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Allow hosted preview domains (e.g. *.e2b.app) in addition to localhost.
const previewHosts = ['.e2b.app', 'localhost', '127.0.0.1']

// Local testing only: forward Supabase API calls to the emulator started by tests/serve-backend.mjs.
const backend = process.env.LOCAL_BACKEND
const proxy = backend
  ? Object.fromEntries(['auth', 'rest', 'storage', 'functions', 'realtime'].map((api) => [`^/${api}/v1`, { target: backend, ws: api === 'realtime' }]))
  : undefined

// The GitHub Pages copy lives in a sub-folder (BASE_PATH), is kept out of search results and
// must not advertise online ordering in link previews.
const previewHtml = {
  name: 'preview-html',
  transformIndexHtml: (html: string) =>
    process.env.VITE_PREVIEW_ONLY !== 'true'
      ? html
      : {
          html: html
            .replace(/(<meta\s+(?:name|property)="(?:og:)?description"\s+content=")[^"]*"/g, '$1Jammu &amp; Kashmiri favourites and comfortable rooms at Season Forever. See our menu, rooms and photos."')
            .replace('to order food and book rooms online', 'to see this website'),
          tags: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' as const }],
        },
}

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss(), previewHtml],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Test builds write into tests/artifacts; they should not reload a running dev server.
  server: { host: '0.0.0.0', allowedHosts: previewHosts, proxy, watch: { ignored: ['**/tests/**'] } },
  preview: { host: '0.0.0.0', allowedHosts: previewHosts, proxy },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Long-lived vendor files stay cached when the app itself is updated.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/, priority: 3 },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 2 },
            { name: 'motion', test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 2 },
          ],
        },
      },
    },
  },
})
