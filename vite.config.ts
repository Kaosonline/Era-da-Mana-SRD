import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icons/*.png'],
      manifest: {
        name: 'Era da Mana RPG - Compêndio de Regras',
        short_name: 'Era da Mana',
        description: 'Compêndio de regras para Era da Mana RPG',
        theme_color: '#2563eb',
        background_color: '#faf8f5',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,json}'],
        // Conteúdo (chunks por categoria + índice) fica fora do precache:
        // entra no cache em runtime conforme é acessado.
        globIgnores: ['**/content-*.js', '**/loader-*.js', '**/content-index.json'],
        runtimeCaching: [
          {
            urlPattern: /^.*\/assets\/content-.*\.js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'content-chunks',
              expiration: {
                maxEntries: 32,
                maxAgeSeconds: 60 * 60 * 24 * 30
              }
            }
          },
          {
            urlPattern: /^.*\/assets\/loader-.*\.js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'content-loaders',
              expiration: {
                maxEntries: 16,
                maxAgeSeconds: 60 * 60 * 24 * 30
              }
            }
          },
          {
            urlPattern: /^.*\/content-index\.json$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'content-index',
              expiration: {
                maxEntries: 1,
                maxAgeSeconds: 60 * 60 * 24 * 7
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  build: {
    // Os chunks de conteúdo (texto bruto dos .md por categoria) passam de
    // 2 MB por natureza; o limite evita ruído de aviso só para eles.
    // Demais chunks ficam bem abaixo de 500 kB.
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('scheduler')) {
              return 'vendor';
            }
            if (id.includes('react-router-dom') || id.includes('react-router')) {
              return 'router';
            }
            return 'vendor';
          }
          if (id.includes('src/contentLoaders/')) {
            const fileName = id.split(/[\\/]/).pop()?.replace(/\.ts$/, '') || 'index';
            return `loader-${fileName}`;
          }
          if (id.includes('src/content/')) {
            const parts = id.split('src/content/');
            if (parts.length > 1) {
              const category = parts[1].split('/')[0];
              return `content-${category}`;
            }
          }
        }
      }
    }
  }
})
