import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],

  base: '/floral-haven/',

  server: {
    host: '0.0.0.0',

    proxy: {
      '/floral-haven/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/floral-haven/, '')
      },

      '/floral-haven/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/floral-haven/, '')
      }
    }
  }
})