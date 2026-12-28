import { defineConfig, devices } from '@playwright/test';

const PORT = 4200;
const onCi = !!process.env['CI'];

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: onCi,
  // Two browsers finding each other take a few seconds, more on a busy computer.
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: onCi
    ? [
        ['github'],
        ['html', { open: 'never' }],
        // For the number of tests in the summary of the run.
        ['json', { outputFile: 'test-results/report.json' }],
      ]
    : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone'],
        launchOptions: {
          args: [
            // A microphone that beeps once a second.
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            // Nothing outside this computer can be reached, the STUN servers included.
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
          ],
        },
      },
    },
  ],
  // Takes the server of `npm start` if it is running.
  webServer: {
    command: 'npm start',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !onCi,
    timeout: 120_000,
  },
});
