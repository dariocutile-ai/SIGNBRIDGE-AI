import { configDefaults, defineConfig } from 'vitest/config';

// Las pruebas de extremo a extremo (e2e/) las ejecuta Playwright, no Vitest.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
