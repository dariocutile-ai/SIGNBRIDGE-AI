// Registro de las predicciones locales en el servidor: solo etiqueta, confianza y tiempo (nunca landmarks),
// para que el panel de estadísticas siga mostrando actividad. Se limita la frecuencia para no saturar la red.
import type { PredictionRecordRequest } from '../api/types';

export type SendRecord = (record: PredictionRecordRequest) => Promise<unknown>;

export interface PredictionRecorder {
  record(prediction: string | null, probability: number, inferenceMs: number): void;
}

export const createPredictionRecorder = (send: SendRecord, { minIntervalMs = 500, now = () => Date.now() } = {}): PredictionRecorder => {
  let last = -Infinity;
  return {
    record(prediction, probability, inferenceMs) {
      const t = now();
      if (t - last < minIntervalMs) return;
      last = t;
      // Un fallo de red no debe afectar al reconocimiento: el registro es solo informativo.
      void send({ prediction, probability, inference_ms: Math.round(inferenceMs * 100) / 100 }).catch(() => undefined);
    },
  };
};
