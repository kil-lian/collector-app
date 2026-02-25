import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      usePolling: true,
      interval: 2000,
      ignored: ['**/node_modules/**', '**/.git/**'],
    },
    host: true,
    strictPort: true,
    port: 5173,
    hmr: {
      clientPort: 5173,
      protocol: 'ws',
      host: 'localhost',
    },
    proxy: {
      '/api/auth': {
        target: 'http://127.0.0.1:3004',
        changeOrigin: true,
        timeout: 30000,
      },
      '/api/catalog': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        timeout: 30000,
      },
      '/api/notifications': {
        target: 'http://127.0.0.1:3003',
        changeOrigin: true,
        timeout: 30000,
      },
    },
  },
})