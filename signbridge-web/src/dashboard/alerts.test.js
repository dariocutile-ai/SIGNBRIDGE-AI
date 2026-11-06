import { describe, expect, it } from 'vitest';
import { buildAlerts } from './alerts';

const healthy = {
  modelAvailable: true,
  modelVerified: true,
  cpu: 20,
  ram: 40,
  latencyMs: 20,
  confidenceAvg: 90,
  totalPredictions: 40,
  configuredProviders: 1,
};

describe('buildAlerts', () => {
  it('informa "todo en orden" cuando no hay problemas', () => {
    const alerts = buildAlerts(healthy);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe('good');
  });

  it('avisa si no hay modelo y lo ordena primero', () => {
    const alerts = buildAlerts({ ...healthy, modelAvailable: false, cpu: 88 });
    expect(alerts[0].id).toBe('no-model');
    expect(alerts.map((a) => a.id)).toContain('cpu');
  });

  it('no emite avisos de métricas desconocidas', () => {
    const alerts = buildAlerts({ ...healthy, cpu: null, ram: undefined, latencyMs: null, confidenceAvg: null });
    expect(alerts.map((a) => a.severity)).toEqual(['good']);
  });

  it('exige un mínimo de predicciones antes de avisar por confianza baja', () => {
    expect(buildAlerts({ ...healthy, confidenceAvg: 40, totalPredictions: 3 }).some((a) => a.id === 'confidence')).toBe(false);
    expect(buildAlerts({ ...healthy, confidenceAvg: 40, totalPredictions: 25 }).some((a) => a.id === 'confidence')).toBe(true);
  });

  it('marca la memoria crítica como grave y la CPU como advertencia', () => {
    expect(buildAlerts({ ...healthy, ram: 95 })[0]).toMatchObject({ id: 'ram', severity: 'bad' });
    expect(buildAlerts({ ...healthy, cpu: 90 })[0]).toMatchObject({ id: 'cpu', severity: 'warn' });
  });

  it('la ausencia de IA externa es solo informativa', () => {
    const alerts = buildAlerts({ ...healthy, configuredProviders: 0 });
    expect(alerts.find((a) => a.id === 'offline-ai').severity).toBe('info');
    expect(alerts.some((a) => a.id === 'all-good')).toBe(true);
  });
});
