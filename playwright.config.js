// Smoke tests against the live site: they catch a broken deploy (blank page, missing CSS, JS error,
// English leaking into the Arabic UI) without needing a build step.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 45000,
  retries: 1,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: process.env.KALIMA_URL || 'https://mindprisoner-vocab-2026.github.io/vocab-next/',
    locale: 'ar-EG',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
