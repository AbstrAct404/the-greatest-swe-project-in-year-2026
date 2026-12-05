import { defineConfig, devices } from '@playwright/test'

// End-to-end smoke tests: the real production build in a real browser, with
// the API faked in e2e/fakeApi.js so no Flask server or MongoDB is needed.
// They use the Google Chrome already installed (GitHub's runners have it too),
// so there's no Playwright browser download.
const PORT = 4173
export const FAKE_API_URL = 'http://api.test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Each worker starts its own Chrome; more than a few at once starts timing out.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    env: { VITE_API_URL: FAKE_API_URL },
    reuseExistingServer: false,
    timeout: 120000,
  },
})
