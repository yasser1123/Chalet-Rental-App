const { defineConfig } = require('@playwright/test');

// The browser test: the web version of the app, talking to the emulator. See "Tests" in the README.
module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4321',
    // Uses the Chrome that is installed, so nothing is downloaded.
    channel: 'chrome',
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    viewport: { width: 420, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node tests/browser/serve.js',
    url: 'http://127.0.0.1:4321',
    reuseExistingServer: false,
  },
});
