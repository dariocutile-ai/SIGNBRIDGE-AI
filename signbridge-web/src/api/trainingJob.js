// Entrenamiento en segundo plano: encola el trabajo y espera su resultado consultando el estado.
import { apiService } from '../services/api';

const sleepDefault = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Consulta un trabajo hasta que termina. `getJob(id)` devuelve el trabajo; `onUpdate` recibe cada estado.
 * Lanza un Error con el motivo si el trabajo falla.
 */
export const pollTrainingJob = async (getJob, id, { intervalMs = 1000, maxWaitMs = 30 * 60 * 1000, onUpdate, sleep = sleepDefault } = {}) => {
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
export const runTrainingJob = async (algorithm, options = {}) => {
  const job = await apiService.startTrainingJob(algorithm);
  options.onUpdate?.(job);
  return pollTrainingJob((id) => apiService.getTrainingJob(id), job.id, options);
};
