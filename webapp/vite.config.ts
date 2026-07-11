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
  plugins: [
    // Tailwind v4 via its official Vite plugin (CSS-first config, no tailwind.config.js).
    tailwindcss(),
    // TanStack Start plugin handles file-based routing codegen + SSR entry wiring.
    tanstackStart(),
    viteReact(),
  ],
})
