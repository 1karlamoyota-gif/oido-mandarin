import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En GitHub Pages la app vive en /<nombre-del-repositorio>/. El flujo de
// publicación pasa ese nombre en BASE_PATH.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/*.svg', 'icons/*.png'],
      manifest: {
        name: 'Oído Mandarín',
        short_name: 'Oído 聽力',
        description: 'Entrena tonos, sonidos, pinyin y dictado en mandarín. Solo voces humanas.',
        lang: 'es',
        theme_color: '#b3261e',
        background_color: '#f7f5f0',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Todo se guarda para usar sin internet, incluidos los ~2.100 audios.
        globPatterns: ['**/*.{js,css,html,svg,png,json,mp3,webmanifest}'],
        globIgnores: ['audio/cw/_list.txt'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    include: ['tests/*.test.ts'],
  },
});
