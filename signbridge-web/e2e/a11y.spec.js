import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { headerAction, login } from './helpers';

// Reglas WCAG 2.0/2.1 A y AA más buenas prácticas, en ambos temas.
const audit = async (page) => {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(summary, 'violaciones de accesibilidad').toEqual([]);
};

const setTheme = (page, theme) => page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);

for (const theme of ['dark', 'light']) {
  test.describe(`accesibilidad (${theme})`, () => {
    test('pantalla de acceso', async ({ page }) => {
      await page.goto('/app');
      await expect(page.getByLabel('ID de operador')).toBeVisible();
      await setTheme(page, theme);
      await audit(page);
    });

    test('consola principal y modos de trabajo', async ({ page, isMobile }) => {
      await login(page);
      await setTheme(page, theme);
      await audit(page);
      const nav = isMobile ? page.locator('.workflow-bottom-nav') : page.locator('.workflow-sidebar');
      for (const mode of ['Capturar', 'Entrenar', 'Academia']) {
        await nav.getByRole('button', { name: new RegExp(mode) }).click();
        await audit(page);
      }
    });

    test('estadísticas y ajustes', async ({ page, isMobile }) => {
      test.skip(isMobile, 'Las acciones de cabecera en móvil viven en el menú; se cubren en escritorio.');
      await login(page);
      await setTheme(page, theme);
      for (const id of ['dashboard', 'settings', 'dictionary', 'profile']) {
        await headerAction(page, id).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.waitForTimeout(1500);
        await audit(page);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });
  });
}
