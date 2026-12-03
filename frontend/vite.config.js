import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    // El navegador usa el mismo enlace; Vite consulta Flask desde la computadora.
    proxy: {
      '/api': 'http://127.0.0.1:5000',
    },
  },
})
