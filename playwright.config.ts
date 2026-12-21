import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/overload/';
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

// Runs against the built app, served from a subpath as on GitHub Pages.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: url },
  webServer: { command: 'node scripts/serve-dist.mjs', url, reuseExistingServer: true },
  projects: [
    // WebKit is the engine behind Safari and every Home Screen app on iPhone.
    { name: 'iphone', testMatch: /smoke|workout|data|stats|ranks/, use: { ...devices['iPhone 15'], ...phone } },
    // Offline and install checks need Chrome's tools.
    { name: 'pwa', testMatch: /pwa/, use: { browserName: 'chromium', ...phone } },
  ],
});
