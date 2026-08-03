import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(),tailwindcss()],
    // Base stays configurable per environment for non-root hosting setups.
    base: env.VITE_BASE || '/',
  }
})
