import { expect, test } from '@playwright/test';
import { ADMIN, VIEWER, headerAction, login } from './helpers';

test.describe('roles', () => {
  test('un lector no puede entrenar ni resetear y ve su rol en el perfil', async ({ page }) => {
    await login(page, VIEWER);
    const train = page.locator('button.btn-secondary', { hasText: 'Entrenar' });
    const reset = page.getByRole('button', { name: /Resetear base de datos/ });
    await expect(train).toBeDisabled();
    await expect(reset).toBeDisabled();
    await expect(train).toHaveAttribute('title', /administrador/i);

    await headerAction(page, 'profile').click();
    await expect(page.getByRole('dialog')).toContainText('Solo lectura');
  });

  test('un administrador ve la auditoría y sus acciones quedan registradas', async ({ page }) => {
    await login(page, ADMIN);
    await headerAction(page, 'dashboard').click();
    const dialog = page.getByRole('dialog', { name: 'Estadísticas' });
    await expect(dialog.getByRole('heading', { name: 'Auditoría' })).toBeVisible();
    // El inicio de sesión que acabamos de hacer aparece en la bitácora.
    await expect(dialog.getByRole('cell', { name: 'login' }).first()).toBeVisible();
  });

  test('un lector no ve el widget de auditoría', async ({ page }) => {
    await login(page, VIEWER);
    await headerAction(page, 'dashboard').click();
    const dialog = page.getByRole('dialog', { name: 'Estadísticas' });
    await expect(dialog.getByText('Salud del sistema')).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Auditoría' })).toHaveCount(0);
  });

  test('el servidor rechaza una acción administrativa de un lector aunque se intente directamente', async ({ page, request }) => {
    await login(page, VIEWER);
    const response = await request.post('http://127.0.0.1:8091/api/auth/token', { form: { username: VIEWER, password: 'e2e-test-password-123' } });
    const { access_token: token } = await response.json();
    const denied = await request.delete('http://127.0.0.1:8091/api/reset', { headers: { Authorization: `Bearer ${token}` } });
    expect(denied.status()).toBe(403);
  });
});
