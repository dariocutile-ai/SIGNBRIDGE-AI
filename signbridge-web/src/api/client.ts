// Cliente tipado para los endpoints de avatar, auditoría y entrenamiento.
// El resto de la API sigue en services/api.js y se irá migrando de forma gradual.
import { apiRequest } from '../services/api';
import type {
  AuditResponse,
  AvatarClip,
  AvatarClipList,
  AvatarClipRequest,
  TrainingJob,
  TrainingJobList,
  TrainingRunList,
} from './types';

const json = (body: unknown): { body: string } => ({ body: JSON.stringify(body) });

export const typedApi = {
  getAvatarClips: (): Promise<AvatarClipList> =>
    apiRequest('/avatar/clips', { errorMessage: 'No se pudieron leer las señas del avatar.' }),

  createAvatarClip: (clip: AvatarClipRequest): Promise<{ id: string; status: AvatarClip['status'] }> =>
    apiRequest('/avatar/clips', { method: 'POST', ...json(clip), timeoutMs: 20_000, errorMessage: 'No se pudo guardar la seña.' }),

  validateAvatarClip: (id: string, validatedBy: string, note: string | null) =>
    apiRequest<{ id: string; status: 'validated' }>(`/avatar/clips/${encodeURIComponent(id)}/validate`, {
      method: 'POST',
      ...json({ validated_by: validatedBy, note }),
      errorMessage: 'No se pudo validar la seña.',
    }),

  deleteAvatarClip: (id: string) =>
    apiRequest<{ id: string; deleted: boolean }>(`/avatar/clips/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      errorMessage: 'No se pudo eliminar la seña.',
    }),

  getAuditLog: (limit = 20): Promise<AuditResponse> =>
    apiRequest(`/audit?limit=${encodeURIComponent(limit)}`, { errorMessage: 'No se pudo leer la auditoría.' }),

  startTrainingJob: (algorithm: string): Promise<TrainingJob> =>
    apiRequest(`/train/jobs?algorithm=${encodeURIComponent(algorithm)}`, { method: 'POST', errorMessage: 'No se pudo iniciar el entrenamiento.' }),

  getTrainingJob: (id: string): Promise<TrainingJob> =>
    apiRequest(`/train/jobs/${encodeURIComponent(id)}`, { errorMessage: 'No se pudo consultar el entrenamiento.' }),

  getTrainingJobs: (): Promise<TrainingJobList> =>
    apiRequest('/train/jobs', { errorMessage: 'No se pudo consultar los entrenamientos.' }),

  getTrainingRuns: (limit = 30): Promise<TrainingRunList> =>
    apiRequest(`/train/runs?limit=${encodeURIComponent(limit)}`, { errorMessage: 'No se pudo leer el historial de entrenamientos.' }),
};
