/**
 * Browser tests against the isolated test server (fake Meta, temporary data). Uses the installed Chrome.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '8795'
const python = process.env.E2E_PYTHON ?? (process.platform === 'win32' ? '.venv\\Scripts\\python' : '.venv/bin/python')

// Absolute, because the server reads relative paths from the project folder and not from this one.
const dist = resolve(dirname(fileURLToPath(import.meta.url)), process.env.E2E_DIST ?? 'dist')

export default defineConfig({
  testDir: 'e2e',
  // CI uploads this folder when a test fails. Its name must not start with a dot, or the upload skips it.
  outputDir: 'test-results',
  timeout: 50_000,
  workers: 1,
  // `github` puts the name of a failed test on the run's page, which is readable without signing in.
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, channel: 'chrome', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', screenshot: 'only-on-failure', trace: 'retain-on-failure', actionTimeout: 8_000, contextOptions: { reducedMotion: 'reduce' } },
  webServer: {
    command: `${python} -m tests.e2e_server`,
    cwd: '../backend',
    url: `http://127.0.0.1:${port}/api/health`,
    env: { E2E_PORT: port, CONTENTFLOW_FRONTEND_DIST: dist, PYTHONUTF8: '1' },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
})
