import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiService } from '../services/api';
import { typedApi } from './client';
import { registerClips } from '../avatar/clips';

export const DASHBOARD_REFRESH_MS = 8_000;

// ------------------------------------------------------------------ estado del servicio
/** ¿Responde la API? Online: cada 5 s; sin conexión: reintenta cada 3 s. */
export const useApiHealthQuery = (enabled = true) => useQuery({
  queryKey: ['health'],
  queryFn: () => apiService.checkStatus(),
  enabled,
  retry: false,
  staleTime: 0,
  refetchInterval: (query) => (query.state.data ? 5_000 : 3_000),
  refetchIntervalInBackground: true,
});

/** Estado del modelo (solo mientras la API responde). */
export const useModelStatusQuery = (enabled = true) => useQuery({
  queryKey: ['model', 'status'],
  queryFn: () => apiService.getModelStatus(),
  enabled,
  retry: false,
  staleTime: 0,
  refetchInterval: 5_000,
});

// ------------------------------------------------------------------ dashboard
/** Datos del panel de estadísticas, con actualización automática. */
export const useDashboardQueries = (isAdmin) => {
  const common = { refetchInterval: DASHBOARD_REFRESH_MS, staleTime: 2_000 };
  const [session, model, ai, system, audit, runs, jobs] = useQueries({
    queries: [
      { queryKey: ['stats', 'session'], queryFn: () => apiService.getSessionStats(), ...common },
      { queryKey: ['stats', 'model'], queryFn: () => apiService.getModelStats(), ...common },
      { queryKey: ['ai', 'status'], queryFn: () => apiService.getAIStatus().catch(() => null), ...common },
      { queryKey: ['system', 'metrics'], queryFn: () => apiService.getSystemMetrics().catch(() => null), ...common },
      { queryKey: ['audit', 20], queryFn: () => typedApi.getAuditLog(20), enabled: isAdmin, retry: false, ...common },
      { queryKey: ['training', 'runs'], queryFn: () => typedApi.getTrainingRuns(12), ...common },
      // Mientras haya un entrenamiento en curso se consulta cada 2 s; si no, con el ritmo normal.
      {
        queryKey: ['training', 'jobs'],
        queryFn: () => typedApi.getTrainingJobs(),
        staleTime: 0,
        refetchInterval: (query) => (query.state.data?.active ? 2_000 : DASHBOARD_REFRESH_MS),
      },
    ],
  });
  const all = [session, model, ai, system, runs, jobs];
  const loading = session.isPending || model.isPending;
  return {
    stats: session.data ?? null,
    modelStats: model.data ?? null,
    aiStatus: ai.data ?? null,
    system: system.data ?? null,
    auditEntries: audit.data?.entries ?? null,
    trainingRuns: runs.data?.runs ?? [],
    activeTraining: jobs.data?.active ?? null,
    loading,
    refreshing: !loading && all.some((query) => query.isFetching),
    // Solo se informa de error si no hay nada que mostrar; con datos previos se conservan.
    error: !session.data && session.isError ? (session.error?.message || 'No se pudo cargar el dashboard.') : '',
    updatedAt: session.dataUpdatedAt ? new Date(session.dataUpdatedAt) : null,
    refetch: () => Promise.all(all.map((query) => query.refetch())),
  };
};

// ------------------------------------------------------------------ señas del avatar
export const AVATAR_CLIPS_KEY = ['avatar', 'clips'];

/** Señas guardadas. Al llegar, se registran en la biblioteca viva que usa el reproductor. */
export const useAvatarClipsQuery = () => useQuery({
  queryKey: AVATAR_CLIPS_KEY,
  queryFn: async () => {
    const { clips } = await typedApi.getAvatarClips();
    registerClips(clips);
    return clips;
  },
  staleTime: 30_000,
});

export const useAvatarClipMutations = () => {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: AVATAR_CLIPS_KEY });
  return {
    save: useMutation({ mutationFn: (request) => typedApi.createAvatarClip(request), onSuccess: refresh }),
    validate: useMutation({ mutationFn: ({ id, name, note }) => typedApi.validateAvatarClip(id, name, note ?? null), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id) => typedApi.deleteAvatarClip(id), onSuccess: refresh }),
  };
};
