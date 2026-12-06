/// <reference types="vitest" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
  server: {
    proxy: {
      '/api': {
        target: 'https://kushdental.in',
        changeOrigin: true,
        secure: false,
        headers: {
          Origin: 'https://kushdental.in',
          Referer: 'https://kushdental.in/',
        },
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('node_modules')) {
            // Isolate large presentation and animation libraries into dedicated cached vendor chunks
            if (norm.includes('framer-motion')) return 'vendor-motion';
            if (norm.includes('lucide-react')) return 'vendor-icons';
            if (norm.includes('gsap') || norm.includes('lenis')) return 'vendor-scroll';
          }
        },
      },
    },
  },
})
