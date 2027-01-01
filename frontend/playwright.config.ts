/**
 * Browser tests against the isolated test server (fake Meta, temporary data). Uses the installed Chrome.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '8795'
const python = process.env.E2E_PYTHON ?? (process.platform === 'win32' ? '.venv\\Scripts\\python' : '.venv/bin/python')

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.tmp/e2e',
  timeout: 50_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, channel: 'chrome', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', screenshot: 'only-on-failure', actionTimeout: 8_000, contextOptions: { reducedMotion: 'reduce' } },
  webServer: {
    command: `${python} -m tests.e2e_server`,
    cwd: '../backend',
    url: `http://127.0.0.1:${port}/api/health`,
    env: { E2E_PORT: port, CONTENTFLOW_FRONTEND_DIST: process.env.E2E_DIST ?? '../frontend/dist' },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
})
