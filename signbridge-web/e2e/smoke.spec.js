import { expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD, login } from './helpers';

test.describe('acceso', () => {
  test('rechaza una contraseña incorrecta con un mensaje claro', async ({ page }) => {
    await page.goto('/app');
    await page.getByLabel('ID de operador').fill(ADMIN);
    await page.getByLabel('Contraseña de sesión').fill('incorrecta-123');
    await page.getByRole('button', { name: /Autorizar acceso/ }).click();
    await expect(page.getByRole('alert')).toContainText(/incorrectas/i);
    await expect(page.getByRole('heading', { name: 'Visor de inferencia' })).toHaveCount(0);
  });

  test('permite mostrar y ocultar la contraseña', async ({ page }) => {
    await page.goto('/app');
    const field = page.getByLabel('Contraseña de sesión');
    await field.fill(E2E_PASSWORD);
    await expect(field).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
    await expect(field).toHaveAttribute('type', 'text');
  });

  test('un acceso correcto abre la consola', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('button', { name: /Iniciar reconocimiento/ })).toBeVisible();
  });
});

test.describe('tema', () => {
  test('respeta y conserva la preferencia de tema', async ({ page }) => {
    // Solo establece la preferencia la primera vez; así la recarga demuestra que se conserva.
    await page.addInitScript(() => {
      if (!localStorage.getItem('signbridge-color-scheme')) localStorage.setItem('signbridge-color-scheme', 'light');
    });
    await page.goto('/app');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.evaluate(() => localStorage.setItem('signbridge-color-scheme', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
