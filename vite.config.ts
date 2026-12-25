import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [svelte()],
  // The game, and the page with commands in pictures.
  build: { rolldownOptions: { input: ['index.html', 'commands.html'] } },
  // Comparing with real Git starts many small processes, and a busy computer needs time for that.
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
