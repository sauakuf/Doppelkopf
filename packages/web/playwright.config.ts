import { defineConfig, devices } from '@playwright/test';

/**
 * Ende-zu-Ende-Tests im Browser: gegen den statischen Build (vite preview).
 * Lokal: npm run e2e -w @doppelkopf/web (vorher npx playwright install chromium).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  fullyParallel: true,
  // Die Tests warten meist (Pausen der Computergegner), deshalb auf GitHub alle Kerne statt nur der Hälfte.
  workers: process.env.CI ? '100%' : undefined,
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'handy', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    {
      // Testserver für das Online-Spiel (Weiterleitung und Server-Tisch wie im Worker).
      command: 'node e2e/dev-server-runner.mjs 8799',
      url: 'http://127.0.0.1:8799/server-info',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
