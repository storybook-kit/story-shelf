import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// The app shell only is public; every book page comes from the page Worker after sign-in, and the
// service worker never caches those responses. The demo's sample books come from their own Worker.
// The demo-only site (scripts/demo-site.ts) is served from a project path such as /story-shelf/.
const base = process.env.STORY_SHELF_BASE || '/';

export default defineConfig({
  base,
  // The demo-only site reads no .env file, so no deployment's settings can reach it.
  envDir: process.env.VITE_DEMO_ONLY === '1' ? false : undefined,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Story Shelf',
        short_name: 'Story Shelf',
        description: 'Our family storybooks, on one shelf',
        theme_color: '#3b2a1e',
        background_color: '#f4ecdf',
        display: 'standalone',
        orientation: 'any',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/pdf.worker*'],
        navigateFallbackDenylist: [/^\/__\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [],
      },
    }),
  ],
  build: { target: 'es2022', sourcemap: true },
});
