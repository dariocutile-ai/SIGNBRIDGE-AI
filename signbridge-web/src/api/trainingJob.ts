// Entrenamiento en segundo plano: encola el trabajo y espera su resultado consultando el estado.
import { typedApi } from './client';
import type { TrainingJob } from './types';

const sleepDefault = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

export interface PollOptions {
  intervalMs?: number;
  maxWaitMs?: number;
  onUpdate?: (job: TrainingJob) => void;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Consulta un trabajo hasta que termina. `getJob(id)` devuelve el trabajo; `onUpdate` recibe cada estado.
 * Lanza un Error con el motivo si el trabajo falla.
 */
export const pollTrainingJob = async (
  getJob: (id: string) => Promise<TrainingJob>,
  id: string,
  { intervalMs = 1000, maxWaitMs = 30 * 60 * 1000, onUpdate, sleep = sleepDefault }: PollOptions = {},
): Promise<TrainingJob> => {
  const startedAt = Date.now();
  for (;;) {
    const job = await getJob(id);
    onUpdate?.(job);
    if (job.status === 'succeeded') return job;
    if (job.status === 'failed') throw new Error(job.message || 'El entrenamiento falló.');
    if (Date.now() - startedAt > maxWaitMs) throw new Error('El entrenamiento tarda demasiado; consulta el historial más tarde.');
    await sleep(intervalMs);
  }
};

/** Encola un entrenamiento y devuelve el trabajo terminado. */
export const runTrainingJob = async (algorithm: string, options: PollOptions = {}): Promise<TrainingJob> => {
  const job = await typedApi.startTrainingJob(algorithm);
  options.onUpdate?.(job);
  return pollTrainingJob((id) => typedApi.getTrainingJob(id), job.id, options);
};
