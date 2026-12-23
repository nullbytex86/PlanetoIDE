import { defineConfig } from '@playwright/test'

/** Screenshots of the PHASE 4 views; not part of `npm run test:e2e`. */
export default defineConfig({
  testDir: '.',
  testMatch: '*.shots.ts',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
})
