import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      usePolling: true, // Indispensable pour que le Hot Reload marche bien sur Windows
    },
    host: true, // Indispensable pour que Docker expose le port
    strictPort: true,
    port: 5173,
  }
})