import { defineConfig, devices } from '@playwright/test';

// Runs inside `firebase emulators:exec` (bun run e2e): the app is built against the emulators and a
// demo project, and the page server stands in for Google. Nothing here can reach production.
const emulatorEnv = 'VITE_USE_EMULATORS=1 VITE_FIREBASE_PROJECT_ID=demo-storybooks VITE_FIREBASE_API_KEY=demo-key VITE_CAST_APP_ID=TESTCAST VITE_PAGES_URL=http://127.0.0.1:8787 VITE_DEMO_URL=http://127.0.0.1:8788';

// The sample library in the tests reads three invented fixture books (scripts/demo-fixture.ts), not demo/.
const DEMO_FIXTURE = 'e2e/fixtures/demo';

const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };
const PHONE = devices['Pixel 7'];
// The tests of the signed-in library share one emulated Firestore, which its first test empties, so
// they run one after another: the desktop's, then the phone's. The rest read only the sample
// library's static files, and run beside them.
const LIBRARY = /library\.spec/;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  // A public repository's CI runner has 4 cores.
  workers: process.env.CI ? 3 : 5,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4180', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', testMatch: LIBRARY, use: DESKTOP },
    { name: 'phone', testMatch: LIBRARY, use: PHONE, dependencies: ['desktop'] },
    { name: 'desktop-samples', fullyParallel: true, testIgnore: [LIBRARY, /demo-site/], use: DESKTOP },
    { name: 'phone-samples', fullyParallel: true, testIgnore: [LIBRARY, /demo-site/], use: PHONE },
    // The demo-only site (scripts/demo-site.ts), as GitHub Pages serves it: under /story-shelf/.
    { name: 'demo-site', fullyParallel: true, testMatch: /demo-site/, use: { ...devices['Pixel 7'], baseURL: 'http://127.0.0.1:4190' } },
  ],
  webServer: [
    { command: 'bun scripts/dev-pages.ts', url: 'http://127.0.0.1:8787/__drive', reuseExistingServer: false },
    { command: `STORY_SHELF_DEMO_DIR=${DEMO_FIXTURE} bun scripts/dev-samples.ts`, url: 'http://127.0.0.1:8788/shelf.json', reuseExistingServer: false },
    { command: `${emulatorEnv} bunx vite build --mode e2e && bunx vite preview --port=4180 --host 127.0.0.1 --strictPort`, url: 'http://127.0.0.1:4180', reuseExistingServer: false, timeout: 120_000 },
    {
      command: `STORY_SHELF_DEMO_DIR=${DEMO_FIXTURE} bun scripts/demo-site.ts --out test-results/demo-site && STORY_SHELF_BASE=/story-shelf/ bunx vite preview --outDir test-results/demo-site --port=4190 --host 127.0.0.1 --strictPort --bypass-lock`,
      url: 'http://127.0.0.1:4190/story-shelf/',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
