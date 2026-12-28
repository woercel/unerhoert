import { defineConfig } from '@playwright/test';
import e2e from '../../playwright.config';

/** `npm run pictures`: takes the pictures of the app in the README, in rooms like in the tests. */
export default defineConfig(e2e, {
  testDir: '.',
  testMatch: 'pictures.ts',
  outputDir: '../../test-results',
  // Several rooms at once would show in the rates.
  workers: 1,
  timeout: 180_000,
});
