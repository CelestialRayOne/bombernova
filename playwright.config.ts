import { defineConfig, devices } from '@playwright/test';

// Smoke tests against the production build: in Chromium (vite preview) and in the desktop app itself (Electron,
// tests/e2e/desktop.spec.ts). The GPU flags make headless Chromium on Windows render rotated sprites correctly
// (ANGLE/D3D11 instead of the software fallback).
const gpuArgs = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run build:electron && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /desktop\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, launchOptions: { args: gpuArgs } },
    },
    {
      // The packaged-style desktop app (Electron) with a throwaway data folder.
      name: 'desktop-app',
      testMatch: /desktop\.spec\.ts/,
    },
  ],
});
