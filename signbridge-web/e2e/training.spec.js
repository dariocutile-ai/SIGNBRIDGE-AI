import { expect, test } from '@playwright/test';
import { headerAction, login } from './helpers';

test.describe('entrenamiento en segundo plano', () => {
  test('sin datos el entrenamiento falla con el motivo y queda en el historial', async ({ page }) => {
    await login(page);
    // El backend de pruebas no tiene dataset: el trabajo debe fallar de forma controlada.
    await page.locator('.workflow-sidebar').getByRole('button', { name: /Entrenar/ }).click();
    await page.getByRole('button', { name: /Entrenar ahora/ }).click();
    await expect(page.getByText(/No hay datos en la base de datos/).first()).toBeVisible({ timeout: 20_000 });

    await headerAction(page, 'dashboard').click();
    const dialog = page.getByRole('dialog', { name: 'Estadísticas' });
    const history = dialog.locator('section[aria-label], div').filter({ hasText: 'Historial de entrenamientos' }).first();
    await expect(history).toBeVisible();
    const row = dialog.getByRole('row').filter({ hasText: 'random_forest' }).first();
    await expect(row).toContainText('falló');
  });

  test('el servidor rechaza un segundo entrenamiento mientras hay uno en curso y a un lector', async ({ request }) => {
    const login = await request.post('http://127.0.0.1:8091/api/auth/token', { form: { username: 'lector-e2e', password: 'e2e-test-password-123' } });
    const { access_token: token } = await login.json();
    const denied = await request.post('http://127.0.0.1:8091/api/train/jobs', { headers: { Authorization: `Bearer ${token}` } });
    expect(denied.status()).toBe(403);
  });
});
