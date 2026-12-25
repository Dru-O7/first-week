import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const csp =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** Offline play. `prompt` means a new version never reloads the page on its own. */
const offline = VitePWA({
  registerType: 'prompt',
  injectRegister: false, // src/adapters/updates.ts does it
  workbox: { globPatterns: ['**/*.{html,js,css,woff2,svg,png}'] },
  manifest: {
    name: 'Detached HEAD',
    short_name: 'Detached HEAD',
    description: 'A dungeon you fight through with real Git commands. No Git knowledge needed.',
    start_url: '/',
    display: 'standalone',
    theme_color: '#15171C',
    background_color: '#15171C',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
});

export default defineConfig({
  plugins: [svelte(), offline],
  build: { target: 'es2023', modulePreload: { polyfill: false } },
  preview: { headers: { 'Content-Security-Policy': csp } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
