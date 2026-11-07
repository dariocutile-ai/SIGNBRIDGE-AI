import { describe, expect, it, vi } from 'vitest';
import { LocalSignModel, hasEnoughSignal, pickPrediction, type InferenceBackend } from './localModel';
import { createPredictionRecorder } from './predictionRecorder';
import type { BrowserModelInfo, PredictionRecordRequest } from '../api/types';

const info: BrowserModelInfo = {
  sha256: 'abc', size_bytes: 1, features: 6, classes: ['A', 'HOLA', 'Ñ'], algorithm: 'random_forest',
  source_sha256: 'x', generated_at: '2026-11-07T00:00:00+00:00', confidence_threshold: 0.4, min_nonzero_values: 3,
};

const backendReturning = (values: number[]): InferenceBackend & { run: ReturnType<typeof vi.fn> } => ({
  run: vi.fn(async () => Float32Array.from(values)),
});

describe('hasEnoughSignal y pickPrediction (mismas reglas que el servidor)', () => {
  it('exige un mínimo de valores no nulos', () => {
    expect(hasEnoughSignal([0, 0, 0, 0, 0, 0], 3)).toBe(false);
    expect(hasEnoughSignal([0.2, 0, 0.1, 0, 0.3, 0], 3)).toBe(true);
    expect(hasEnoughSignal([1e-9, 1e-9, 1e-9], 1)).toBe(false);
  });

  it('elige la clase más probable solo por encima del umbral (estrictamente mayor)', () => {
    expect(pickPrediction([0.1, 0.7, 0.2], ['A', 'HOLA', 'Ñ'], 0.4)).toEqual({ prediction: 'HOLA', probability: expect.closeTo(0.7, 5) });
    expect(pickPrediction([0.4, 0.3, 0.3], ['A', 'HOLA', 'Ñ'], 0.4)).toEqual({ prediction: null, probability: 0 });
    expect(pickPrediction([], [], 0.4)).toEqual({ prediction: null, probability: 0 });
  });
});

describe('LocalSignModel', () => {
  it('predice con el backend y conserva la Ñ', async () => {
    const model = new LocalSignModel(info, backendReturning([0.05, 0.05, 0.9]));
    const result = await model.predict([0.1, 0.2, 0.3, 0, 0, 0]);
    expect(result.prediction).toBe('Ñ');
    expect(result.probability).toBeCloseTo(0.9, 5);
    expect(result.inferenceMs).toBeGreaterThanOrEqual(0);
  });

  it('sin señal suficiente no consulta al modelo', async () => {
    const backend = backendReturning([1, 0, 0]);
    const result = await new LocalSignModel(info, backend).predict([0, 0, 0, 0, 0, 0]);
    expect(result).toMatchObject({ prediction: null, probability: 0 });
    expect(backend.run).not.toHaveBeenCalled();
  });

  it('rechaza un número de valores distinto al que espera el modelo', async () => {
    await expect(new LocalSignModel(info, backendReturning([1, 0, 0])).predict([0.1, 0.2])).rejects.toThrow(/espera 6 valores/);
  });
});

describe('createPredictionRecorder', () => {
  it('limita la frecuencia y nunca envía landmarks', () => {
    let clock = 0;
    const send = vi.fn<(record: PredictionRecordRequest) => Promise<unknown>>(async () => undefined);
    const recorder = createPredictionRecorder(send, { minIntervalMs: 500, now: () => clock });
    recorder.record('HOLA', 0.91234, 3.14159);
    clock = 100;
    recorder.record('A', 0.5, 2); // dentro del intervalo: se omite
    clock = 600;
    recorder.record(null, 0, 1.5);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(1, { prediction: 'HOLA', probability: 0.91234, inference_ms: 3.14 });
    expect(Object.keys(send.mock.calls[1][0]).sort()).toEqual(['inference_ms', 'prediction', 'probability']);
  });

  it('un fallo de red no propaga errores', async () => {
    const recorder = createPredictionRecorder(async () => { throw new Error('sin conexión'); }, { now: () => 0 });
    expect(() => recorder.record('A', 0.9, 1)).not.toThrow();
    await Promise.resolve();
  });
});
