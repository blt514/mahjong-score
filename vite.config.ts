import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages などのサブパスで公開する場合は、環境変数 BASE_PATH に "/リポジトリ名/" を入れてビルドする
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      // 対局中に勝手に再読み込みされないよう、更新は知らせるだけにする
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '点数計算器モンパくん',
        short_name: 'モンパくん',
        description: '卓の真ん中に置いて使う、麻雀の点棒管理アプリ',
        lang: 'ja',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f1714',
        theme_color: '#0f1714',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
