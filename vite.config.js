import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    watch: {
      // Windows does not fire native FS events — polling fixes hot reload
      usePolling: true,
      interval: 300,
    },
    hmr: true,
  }
})
