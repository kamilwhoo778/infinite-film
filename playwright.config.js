import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:5217', headless: true },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5217 --strictPort',
    url: 'http://127.0.0.1:5217',
    reuseExistingServer: false
  }
});
