import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  timeout: 60_000, // a whole day is a long test
  use: { baseURL: 'http://localhost:4300', trace: 'retain-on-failure', actionTimeout: 6_000 },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true } },
  ],
  webServer: { command: 'npx vite preview --port 4300 --strictPort', port: 4300, reuseExistingServer: true },
});
