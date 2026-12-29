import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // 相対パスにして、GitHub Pages のサブフォルダでも動くようにする
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'ツクモバースト',
        short_name: 'ツクモバースト',
        lang: 'ja',
        display: 'fullscreen',
        start_url: './',
        scope: './',
        background_color: '#4b3a78',
        theme_color: '#4b3a78',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
})
