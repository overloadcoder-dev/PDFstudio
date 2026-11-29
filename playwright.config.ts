import { defineConfig } from '@playwright/test'

const path = process.env.NUXT_APP_BASE_URL || '/'
const port = process.env.PDFSTUDIO_PORT || '4173'
const baseURL = 'http://127.0.0.1:' + port + path
export default defineConfig({
  testDir: './tests/browser',
  workers: 2,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PDFSTUDIO_BROWSER || undefined,
    trace: 'retain-on-failure',
  },
  webServer: process.env.PDFSTUDIO_EXTERNAL_PREVIEW ? undefined : {
    command: 'node scripts/serve-static.mjs',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
})
