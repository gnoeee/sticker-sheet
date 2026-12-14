import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: false,
  reporter: 'list',
  use: {
    // PW_BASE_URL lets you test another server (e.g. `vite preview` of the production build).
    baseURL: process.env.PW_BASE_URL ?? 'http://localhost:5179',
    // Uses the Microsoft Edge already installed on Windows (no browser download needed).
    // Set PW_CHANNEL=chromium after `npx playwright install chromium` to use Playwright's own browser.
    channel: process.env.PW_CHANNEL ?? 'msedge',
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  },
  webServer: process.env.PW_BASE_URL ? undefined : {
    command: 'npx vite --port 5179 --strictPort --bypass-lock',
    url: 'http://localhost:5179',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
