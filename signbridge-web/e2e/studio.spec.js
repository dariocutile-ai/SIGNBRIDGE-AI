import { expect, test } from '@playwright/test';
import { login } from './helpers';

// Fotograma sintético de MediaPipe (manos y postura) para probar la grabación sin cámara.
// `window.__avatarBus.inject` solo existe en modo desarrollo.
const injectFrames = (page) => page.evaluate(() => {
  const point = (x, y, z = 0) => ({ x, y, z, visibility: 1 });
  const hand = (base) => Array.from({ length: 21 }, (_, i) => (i === 0 ? point(...base) : point(base[0] + (i % 5) * 0.01, base[1] - Math.ceil(i / 4) * 0.03)));
  let tick = 0;
  const frame = () => {
    const wave = Math.sin(tick / 5);
    const pose = Array.from({ length: 33 }, () => point(0.5, 0.5));
    const world = Array.from({ length: 33 }, () => point(0, 0, 0));
    const set = (i, x, y, wx, wy) => { pose[i] = point(x, y); world[i] = point(wx, wy, 0); };
    set(11, 0.62, 0.35, 0.2, -0.3); set(12, 0.38, 0.35, -0.2, -0.3);
    set(13, 0.66, 0.5, 0.24, -0.05); set(14, 0.34, 0.4, -0.25, -0.18 + 0.05 * wave);
    set(15, 0.68, 0.62, 0.26, 0.18); set(16, 0.3 - 0.05 * wave, 0.22, -0.2, -0.42 + 0.06 * wave);
    set(23, 0.57, 0.7, 0.1, 0.25); set(24, 0.43, 0.7, -0.1, 0.25);
    tick += 1;
    return { timestampMs: 1000 + tick * 66, leftHand: hand([0.68, 0.62]), rightHand: hand([0.3, 0.22]), pose, poseWorld: world, face: null };
  };
  window.__injector = setInterval(() => window.__avatarBus.inject(frame()), 66);
});

test.describe('estudio de señas', () => {
  test('graba, guarda como borrador y la seña queda disponible; el administrador la valida', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page);
    await page.getByRole('button', { name: 'Abrir el estudio de señas' }).click();
    const studio = page.getByRole('dialog', { name: 'Estudio de señas' });
    await expect(studio).toBeVisible();

    // Sin cámara no se puede grabar.
    await expect(studio.getByRole('button', { name: /^Grabar/ })).toBeDisabled();
    await injectFrames(page);
    await expect(studio.getByText('enviando fotogramas')).toBeVisible();

    const gloss = `E2E_${Date.now().toString().slice(-6)}`;
    await studio.getByLabel('Seña (glosa)').fill(gloss);
    await studio.getByRole('button', { name: /^Grabar/ }).click();
    await expect(studio.getByText('Prepárate')).toBeVisible();
    await expect(studio.getByText(/Grabando…/)).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(2500);
    await studio.getByRole('button', { name: 'Detener' }).click();
    await expect(studio.getByText(/Revisa la grabación/)).toBeVisible();

    // Sin consentimiento no se puede guardar.
    const save = studio.getByRole('button', { name: /Guardar como borrador/ });
    await expect(save).toBeDisabled();
    await studio.getByLabel(/autoriza guardar este movimiento/).check();
    await save.click();
    await expect(studio.getByText(/guardada como borrador/)).toBeVisible();

    const row = studio.getByRole('listitem').filter({ hasText: gloss });
    await expect(row).toContainText('Borrador');

    // Validación por el administrador.
    await row.getByRole('button', { name: 'Validar' }).click();
    await row.getByLabel(/Nombre de quien la validó/).fill('Persona Revisora');
    await row.getByRole('button', { name: /Confirmar validación/ }).click();
    await expect(row).toContainText('Validada por Persona Revisora');

    await page.evaluate(() => clearInterval(window.__injector));
  });
});
