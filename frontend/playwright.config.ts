import { defineConfig } from '@playwright/test'

const PORT = 8123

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
    env: { DATABASE_URL: 'sqlite:///./e2e_verify.db', COOKIE_SECURE: 'false' },
    url: `http://localhost:${PORT}/api/health`,
  },
})
