import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  server: {
    port: 3000,
  },
  resolve: {
    // Mirror the tsconfig "~/*" -> "src/*" path alias for Vite/runtime.
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Server-only native/heavy modules. They are reached only from server code
  // (DB access, the Playwright PDF pipeline, the node-cron scheduler), so keep
  // them out of Vite's client dep pre-bundling — esbuild cannot bundle the
  // native `.node` addons (better-sqlite3, fsevents) or Playwright's optional
  // chromium-bidi requires, and they must never enter the browser bundle.
  optimizeDeps: {
    exclude: [
      'better-sqlite3',
      'playwright',
      'playwright-core',
      'node-cron',
      'fsevents',
    ],
  },
  ssr: {
    external: ['better-sqlite3', 'playwright', 'playwright-core', 'node-cron'],
  },
  plugins: [
    // Tailwind v4 via its official Vite plugin (CSS-first config, no tailwind.config.js).
    tailwindcss(),
    // TanStack Start plugin handles file-based routing codegen + SSR entry wiring.
    tanstackStart(),
    viteReact(),
  ],
})
