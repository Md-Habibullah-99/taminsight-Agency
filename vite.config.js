import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    // Base stays configurable per environment for non-root hosting setups.
    base: env.VITE_BASE || '/',
    build: {
      rollupOptions: {
        output: {
          // Keep large third-party libraries in their own cacheable chunks.
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('gsap')) return 'gsap'
            if (id.includes('swiper')) return 'swiper'
            if (/react-dom|react-router|[\\/]react[\\/]|scheduler/.test(id)) return 'react'
            return undefined
          },
        },
      },
    },
  }
})
