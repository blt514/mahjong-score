import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { FIREBASE_CONFIG } from './src/sharing/firebaseConfig';

/** アプリのバージョン（package.json の version だけで持つ） */
const APP_VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')).version;

// GitHub Pages などのサブパスで公開する場合は、環境変数 BASE_PATH に "/リポジトリ名/" を入れてビルドする
const base = process.env.BASE_PATH ?? '/';

/**
 * 観戦モード（Firebase）の通信先。自分のデータベースのホスト名と、匿名ログインの先だけを許す
 * （*.firebaseio.com のような広い指定は、ほかの人の Firebase にもデータを送れる道になるため使わない）。
 */
const firebaseHosts = (() => {
  if (!FIREBASE_CONFIG) return [];
  const host = new URL(FIREBASE_CONFIG.databaseURL).host;
  // データベースは、つないだあと同じ地域の別のサーバー（s-gke-….asia-southeast1.firebasedatabase.app など）へ移ることがあるので、地域のドメインごと許す
  const region = host.split('.').slice(1).join('.');
  return [
    `https://${host}`,
    `wss://${host}`,
    `https://*.${region}`,
    `wss://*.${region}`,
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
  ];
})();

/**
 * 読み込める先を自分のサイトだけに制限する（CSP）。
 * 開発サーバーはすぐ反映する仕組みのためにインラインのスクリプトを使うので、ビルドするときだけ入れる。
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  ["connect-src 'self'", ...firebaseHosts].join(' '),
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const cspPlugin: Plugin = {
  name: 'add-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  base,
  plugins: [
    react(),
    cspPlugin,
    VitePWA({
      // 対局中に勝手に再読み込みされないよう、更新は知らせるだけにする
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '点数計算モンパくん',
        short_name: 'モンパくん',
        description: '手元のスマホで記録し、みんなで見られる、麻雀の点数計算アプリ',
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
