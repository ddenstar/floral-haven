import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],

  // GitHub Pages serves the site under /floral-haven/. A host that serves it from
  // its own address sets SITE_BASE=/ when building.
  base: process.env.SITE_BASE || '/floral-haven/',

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