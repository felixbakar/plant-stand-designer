import { defineConfig, devices } from 'playwright/test';

/** Set BASE_URL to test another build, for example the published page. */
const baseURL = process.env.BASE_URL ?? 'http://localhost:4173/plant-stand-designer/';
const gl = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL, locale: 'sv-SE', trace: 'off', acceptDownloads: true },
  webServer: process.env.BASE_URL ? undefined : { command: 'npm run preview', url: baseURL, reuseExistingServer: true },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions: { args: gl } }, testIgnore: /mobile/ },
    { name: 'phone', use: { ...devices['Pixel 7'], launchOptions: { args: gl } }, testMatch: /mobile/ },
    { name: 'iphone', use: { ...devices['iPhone 14'] }, testMatch: /mobile/ },
  ],
});
