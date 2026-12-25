import { defineConfig, devices } from '@playwright/test';

// The app is a single static index.html that loads React/Babel/Supabase from
// CDNs and talks to a live Supabase project. We serve the parent folder over
// http (file:// breaks import maps) and let the tests drive a real browser.
//
// NOTE: tests create real sessions in the configured Supabase project and clean
// them up via "End Session" at the end of the run. They require internet access.
export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Serves the project root (one level up from /tests) so /index.html resolves.
  webServer: {
    command: 'python3 -m http.server 4173 --directory ..',
    url: 'http://localhost:4173/index.html',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
