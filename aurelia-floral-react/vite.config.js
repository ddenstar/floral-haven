import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// TEST_SITE=1 when building adds a visible notice and asks search engines to stay away.
const testSiteNotice = {
  name: 'test-site-notice',
  transformIndexHtml: () => process.env.TEST_SITE !== '1' ? [] : [
    { tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' },
    {
      tag: 'div',
      attrs: { role: 'note', style: 'padding:10px 16px;background:#5b1a2e;color:#fff;font:600 15px/1.4 sans-serif;text-align:center' },
      children: 'Test site. Orders are not real. Please do not enter real personal details.',
      injectTo: 'body-prepend'
    }
  ]
}

export default defineConfig({
  plugins: [react(), testSiteNotice],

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