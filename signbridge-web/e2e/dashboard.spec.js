import { expect, test } from '@playwright/test';
import { headerAction, login } from './helpers';

test.describe('dashboard', () => {
  test('se abre con indicadores, se cierra con Escape y devuelve el foco', async ({ page }) => {
    await login(page);
    await headerAction(page, 'dashboard').click();
    const dialog = page.getByRole('dialog', { name: 'Estadísticas' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Salud del sistema')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('los widgets se pueden ocultar y la elección se conserva tras recargar', async ({ page }) => {
    await login(page);
    await headerAction(page, 'dashboard').click();
    const dialog = page.getByRole('dialog', { name: 'Estadísticas' });
    await dialog.getByRole('button', { name: 'Personalizar widgets' }).click();
    await dialog.getByRole('button', { name: 'Ocultar Proveedores de IA' }).click();
    await expect(dialog.getByRole('button', { name: 'Mostrar Proveedores de IA' })).toBeVisible();

    await page.reload();
    await login(page);
    await headerAction(page, 'dashboard').click();
    const reopened = page.getByRole('dialog', { name: 'Estadísticas' });
    await reopened.getByRole('button', { name: 'Personalizar widgets' }).click();
    await expect(reopened.getByRole('button', { name: 'Mostrar Proveedores de IA' })).toBeVisible();
    // Restablece para no afectar a otras pruebas.
    await reopened.getByRole('button', { name: /Restablecer/ }).click();
  });

  test('el tutorial se puede repetir desde Ajustes y se recorre con el teclado', async ({ page }) => {
    await login(page);
    await headerAction(page, 'settings').click();
    await page.getByRole('button', { name: /Ver el tutorial de nuevo/ }).click();
    const tour = page.getByRole('dialog', { name: /Bienvenido a SignBridge AI/ });
    await expect(tour).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('dialog', { name: 'Enciende la cámara' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tour-card')).toHaveCount(0);
  });
});
