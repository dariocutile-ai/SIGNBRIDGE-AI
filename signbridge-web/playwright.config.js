import process from 'node:process';
import { defineConfig, devices } from '@playwright/test';

// Pruebas de extremo a extremo. Levantan su propio backend (datos temporales) y su propio servidor de
// desarrollo en puertos dedicados, así que no tocan tu base de datos ni tus servidores habituales.
const WEB_PORT = 5175;
const API_PORT = 8091;
const python = process.platform === 'win32' ? 'python' : 'python3';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // el backend de pruebas es único y tiene límites de intentos de acceso
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'movil', use: { ...devices['Pixel 7'] }, testMatch: /(smoke|a11y)\.spec\.js/ },
  ],
  webServer: [
    {
      command: `${python} ../scripts/e2e_backend.py ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --host 127.0.0.1 --strictPort`,
      url: `http://localhost:${WEB_PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_API_URL: `http://localhost:${WEB_PORT}`,
        VITE_API_TARGET: `http://127.0.0.1:${API_PORT}`,
      },
    },
  ],
});
