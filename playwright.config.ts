import { defineConfig, devices } from '@playwright/test';

// Runs inside `firebase emulators:exec` (bun run e2e): the app is built against the emulators and a
// demo project, and the page server stands in for Google. Nothing here can reach production.
const emulatorEnv = 'VITE_USE_EMULATORS=1 VITE_FIREBASE_PROJECT_ID=demo-storybooks VITE_FIREBASE_API_KEY=demo-key VITE_PAGES_URL=http://127.0.0.1:8787 VITE_DEMO_URL=http://127.0.0.1:8788';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4180', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    { command: 'bun scripts/dev-pages.ts', url: 'http://127.0.0.1:8787/__drive', reuseExistingServer: false },
    { command: 'bun scripts/dev-samples.ts', url: 'http://127.0.0.1:8788/shelf.json', reuseExistingServer: false },
    { command: `${emulatorEnv} bunx vite build --mode e2e && bunx vite preview --port=4180 --host 127.0.0.1 --strictPort`, url: 'http://127.0.0.1:4180', reuseExistingServer: false, timeout: 120_000 },
  ],
});
