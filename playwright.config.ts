import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4300', trace: 'retain-on-failure' },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true } },
  ],
  webServer: { command: 'npx vite preview --port 4300 --strictPort', port: 4300, reuseExistingServer: true },
});
