import { defineConfig } from '@playwright/test';

// Tests the built page, so it can run beside the dev server. Uses the Chrome installed on this computer.
export default defineConfig({
  testDir: 'tests/browser',
  use: { channel: 'chrome', baseURL: 'http://localhost:5199', viewport: { width: 1440, height: 900 } },
  webServer: { command: 'npx vite build && npx vite preview --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false },
});
