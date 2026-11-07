import { expect } from '@playwright/test';

// Credenciales del backend temporal de pruebas (scripts/e2e_backend.py). No existen fuera de las pruebas.
export const E2E_PASSWORD = 'e2e-test-password-123';
export const ADMIN = 'admin-e2e';
export const VIEWER = 'lector-e2e';

/** Inicia sesión y cierra el tutorial si aparece. */
export async function login(page, user = ADMIN, password = E2E_PASSWORD) {
  await page.addInitScript(() => {
    try { localStorage.setItem('signbridge_onboarding_done', 'true'); } catch { /* sin almacenamiento */ }
  });
  await page.goto('/app');
  await page.getByLabel('ID de operador').fill(user);
  await page.getByLabel('Contraseña de sesión').fill(password);
  await page.getByRole('button', { name: /Autorizar acceso/ }).click();
  await expect(page.getByRole('heading', { name: 'Visor de inferencia' })).toBeVisible();
}

/** Abre una acción de la cabecera (escritorio) por su identificador. */
export const headerAction = (page, id) => page.locator(`[data-header-action="${id}"]`);
