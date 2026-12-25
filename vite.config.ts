import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const csp =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export default defineConfig({
  plugins: [svelte()],
  build: { target: 'es2023', modulePreload: { polyfill: false } },
  preview: { headers: { 'Content-Security-Policy': csp } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
