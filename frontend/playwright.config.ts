import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const PORT = 8123
const databaseFile = join(tmpdir(), `docshare-e2e-${Date.now()}.db`).replaceAll('\\', '/')

// Runs against the production build served by FastAPI, using a throwaway SQLite database.
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: `${process.env.PYTHON ?? 'python'} -m uvicorn app.main:app --port ${PORT}`,
    cwd: '../backend',
    env: { DATABASE_URL: `sqlite:///${databaseFile}`, COOKIE_SECURE: 'false' },
    url: `http://localhost:${PORT}/api/health`,
  },
})
