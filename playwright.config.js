import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // On GitHub's Windows machines the first pages in a new Firefox can take over
  // ten seconds to respond. A check that passes still moves on at once.
  timeout: 60000,
  expect: { timeout: 20000 },
  use: { baseURL: `http://localhost:${PORT}/blackbox/`, trace: 'retain-on-failure' },
  webServer: { command: 'node tests/server.js', url: `http://localhost:${PORT}/blackbox/`, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chrome-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'android-phone', use: { ...devices['Pixel 7'] } },
    { name: 'android-small', use: { ...devices['Galaxy S9+'] } },
    { name: 'android-landscape', use: { ...devices['Pixel 7 landscape'] } },
    { name: 'safari-mac', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'iphone-landscape', use: { ...devices['iPhone 15 landscape'] } },
    { name: 'ipad', use: { ...devices['iPad (gen 7)'] } },
    { name: 'firefox-desktop', use: { ...devices['Desktop Firefox'] } }
  ]
});
