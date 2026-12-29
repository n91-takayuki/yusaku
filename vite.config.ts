import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // 相対パスにして、GitHub Pages のサブフォルダでも動くようにする
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        // 質感の画像は 3D を選んだときに読み、2回目からは端末に残したものを使う（2D だけの人に先読みさせない）
        runtimeCaching: [{ urlPattern: /\.jpg$/, handler: 'CacheFirst', options: { cacheName: 'yusaku-tex', expiration: { maxEntries: 60 } } }],
      },
      manifest: {
        name: '付喪烈戦',
        short_name: '付喪烈戦',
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
