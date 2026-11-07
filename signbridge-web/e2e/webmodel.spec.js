import { expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD, login } from './helpers';

// Este archivo se llama «webmodel» a propósito: Playwright ejecuta los archivos por orden alfabético y
// aquí se crea un dataset, mientras que `training.spec.js` necesita el backend aún sin datos.
const API = 'http://127.0.0.1:8091';
const FEATURES = 126;
const CLASSES = ['A', 'HOLA', 'SI'];

// Vectores deterministas (sin Math.random) para que la prueba sea reproducible.
const sample = (classIndex, n) =>
  Array.from({ length: FEATURES }, (_, i) => 0.15 + classIndex * 0.25 + ((Math.sin(i * 12.9898 + n * 78.233) + 1) / 2) * 0.05);

test.describe('reconocimiento en el navegador (ONNX)', () => {
  test('el modelo del navegador coincide con el del servidor', async ({ page, request }) => {
    test.setTimeout(120_000);
    const tokenResponse = await request.post(`${API}/api/auth/token`, { form: { username: ADMIN, password: E2E_PASSWORD } });
    const { access_token: token } = await tokenResponse.json();
    const headers = { Authorization: `Bearer ${token}` };

    for (let n = 0; n < 40; n += 1) {
      for (let c = 0; c < CLASSES.length; c += 1) {
        const res = await request.post(`${API}/api/capture`, { headers, data: { label: CLASSES[c], landmarks: sample(c, n) } });
        expect(res.ok()).toBeTruthy();
      }
    }

    const started = await request.post(`${API}/api/train/jobs`, { headers });
    expect(started.status()).toBe(202);
    const { id } = await started.json();
    await expect.poll(async () => (await (await request.get(`${API}/api/train/jobs/${id}`, { headers })).json()).status, { timeout: 90_000 }).toMatch(/succeeded|failed/);
    const job = await (await request.get(`${API}/api/train/jobs/${id}`, { headers })).json();
    expect(job.status, job.error ?? '').toBe('succeeded');

    const status = await (await request.get(`${API}/api/model/browser`, { headers })).json();
    expect(status.available, status.reason ?? '').toBe(true);
    expect(status.info.classes).toEqual(CLASSES);

    // Muestras nuevas (no vistas en el entrenamiento) más una sin señal.
    const probes = [sample(0, 101), sample(1, 102), sample(2, 103), sample(1, 104).map((v) => v * 1.02), Array(FEATURES).fill(0)];
    const server = [];
    for (const landmarks of probes) {
      const res = await request.post(`${API}/api/predict`, { headers, data: { landmarks } });
      server.push(await res.json());
    }

    await login(page);
    const local = await page.evaluate(async (vectors) => {
      const { loadLocalModel } = await import('/src/inference/localModel.ts');
      const model = await loadLocalModel();
      const out = [];
      for (const landmarks of vectors) out.push(await model.predict(landmarks));
      return out;
    }, probes);

    expect(local).toHaveLength(server.length);
    local.forEach((result, i) => {
      expect(result.prediction, `muestra ${i}`).toBe(server[i].prediction ?? null);
      expect(Math.abs(result.probability - (server[i].probability ?? 0)), `probabilidad ${i}`).toBeLessThan(1e-3);
    });
    expect(local[0].prediction).toBe('A');
  });
});
