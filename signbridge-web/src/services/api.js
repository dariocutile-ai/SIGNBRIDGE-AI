const RAW_API_BASE =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:8080';

const API_BASE = RAW_API_BASE.replace(/\/+$/, '');
const API_URL = `${API_BASE}/api`;
const TRAIN_TIMEOUT_MS = Number(import.meta.env.VITE_TRAIN_TIMEOUT_MS || 10 * 60 * 1000);
const SEQUENCE_TRAIN_TIMEOUT_MS = Number(import.meta.env.VITE_SEQUENCE_TRAIN_TIMEOUT_MS || 30 * 60 * 1000);

let sessionToken = '';

const getToken = () => sessionToken;

const fetchWithTimeout = async (url, options = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeout);
  }
};

const getAuthHeaders = (json = true) => {
  const token = getToken();
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const parseJson = async (res, fallbackMessage) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || fallbackMessage);
  }
  return data;
};

/**
 * Petición JSON a la API con sesión, tiempo máximo y mensajes de error del servidor.
 * @template T
 * @param {string} path ruta relativa a /api (p. ej. '/audit')
 * @param {{method?: string, body?: string, timeoutMs?: number, errorMessage?: string}} [options]
 * @returns {Promise<T>}
 */
export const apiRequest = async (path, { method = 'GET', body, timeoutMs, errorMessage = 'No se pudo completar la solicitud.' } = {}) => {
  const res = await fetchWithTimeout(`${API_URL}${path}`, { method, headers: getAuthHeaders(body !== undefined), body }, timeoutMs);
  return parseJson(res, errorMessage);
};

/**
 * Descarga un recurso binario (p. ej. el modelo ONNX) con la sesión actual.
 * @param {string} path ruta relativa a /api
 * @param {{timeoutMs?: number, errorMessage?: string}} [options]
 * @returns {Promise<ArrayBuffer>}
 */
export const apiFetchBuffer = async (path, { timeoutMs = 60000, errorMessage = 'No se pudo descargar el recurso.' } = {}) => {
  const res = await fetchWithTimeout(`${API_URL}${path}`, { headers: getAuthHeaders(false) }, timeoutMs);
  if (!res.ok) throw new Error(errorMessage);
  return res.arrayBuffer();
};

const wsBase = () => API_BASE.replace(/^http/i, 'ws');
const createAuthenticatedSocket = (path) => {
  const token = getToken();
  return token
    ? new WebSocket(`${wsBase()}${path}`, ['signbridge.jwt', token])
    : new WebSocket(`${wsBase()}${path}`);
};

export const apiService = {
  setSessionToken: (token) => {
    sessionToken = typeof token === 'string' ? token : '';
  },

  clearSession: () => {
    sessionToken = '';
  },

  checkStatus: async () => {
    try {
      const res = await fetchWithTimeout(`${API_URL}/health`, { cache: 'no-store' }, 2500);
      const data = await res.json().catch(() => ({}));
      return res.ok && data.status === 'ok';
    } catch {
      return false;
    }
  },

  login: async (username, password) => {
    const formData = new URLSearchParams();
    formData.append('username', username);
    formData.append('password', password);
    const res = await fetchWithTimeout(`${API_URL}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData,
    });
    return parseJson(res, 'Credenciales incorrectas');
  },

  getOperatorProfile: async () => {
    const res = await fetchWithTimeout(`${API_URL}/auth/me`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer el perfil del operador.');
  },

  getAvatarClips: async () => {
    const res = await fetchWithTimeout(`${API_URL}/avatar/clips`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudieron leer las señas del avatar.');
  },

  createAvatarClip: async (clip) => {
    const res = await fetchWithTimeout(`${API_URL}/avatar/clips`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(clip) }, 20000);
    return parseJson(res, 'No se pudo guardar la seña.');
  },

  validateAvatarClip: async (id, validatedBy, note) => {
    const res = await fetchWithTimeout(`${API_URL}/avatar/clips/${encodeURIComponent(id)}/validate`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ validated_by: validatedBy, note: note || null }),
    });
    return parseJson(res, 'No se pudo validar la seña.');
  },

  deleteAvatarClip: async (id) => {
    const res = await fetchWithTimeout(`${API_URL}/avatar/clips/${encodeURIComponent(id)}`, { method: 'DELETE', headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo eliminar la seña.');
  },

  getAuditLog: async (limit = 20) => {
    const res = await fetchWithTimeout(`${API_URL}/audit?limit=${encodeURIComponent(limit)}`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer la auditoría.');
  },

  predict: async (landmarks) => {
    const res = await fetchWithTimeout(`${API_URL}/predict`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ landmarks }),
    });
    return parseJson(res, 'No se pudo ejecutar la prediccion.');
  },

  predictSign: async (landmarks) => apiService.predict(landmarks),

  createPredictSocket: () => createAuthenticatedSocket('/api/ws/predict'),

  createAIChatSocket: () => createAuthenticatedSocket('/api/ws/ai'),

  createMetricsSocket: () => createAuthenticatedSocket('/api/ws/metrics'),

  capture: async (label, landmarks) => {
    const res = await fetchWithTimeout(`${API_URL}/capture`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ label, landmarks }),
    });
    return parseJson(res, 'No se pudo guardar la muestra.');
  },

  captureSign: async (label, landmarks) => apiService.capture(label, landmarks),

  captureSequence: async ({ label, participantCode, consentToStore, datasetSplit = 'development', frames }) => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        label,
        participant_code: participantCode,
        consent_to_store: consentToStore,
        dataset_split: datasetSplit,
        frames,
      }),
    }, 20000);
    return parseJson(res, 'No se pudo guardar la grabación de la seña.');
  },

  captureSignSequence: async (sequence) => apiService.captureSequence(sequence),

  getSignSequenceSummary: async () => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/summary`, { headers: getAuthHeaders(false), cache: 'no-store' });
    return parseJson(res, 'No se pudo leer el resumen de secuencias.');
  },

  getSignSequenceRecords: async () => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences`, { headers: getAuthHeaders(false), cache: 'no-store' });
    const data = await parseJson(res, 'No se pudieron leer las grabaciones guardadas.');
    return data.sequences || [];
  },

  deleteSignSequence: async (sequenceId) => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/${encodeURIComponent(sequenceId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(false),
    });
    return parseJson(res, 'No se pudo borrar la grabación.');
  },

  getSignSequenceModelStatus: async () => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/model`, { headers: getAuthHeaders(false), cache: 'no-store' });
    return parseJson(res, 'No se pudo leer el estado del modelo de señas dinámicas.');
  },

  rollbackSignSequenceModel: async () => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/model/rollback`, {
      method: 'POST',
      headers: getAuthHeaders(false),
    });
    return parseJson(res, 'No se pudo restaurar la versión anterior del modelo dinámico.');
  },

  trainSignSequenceModel: async () => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/train`, {
      method: 'POST',
      headers: getAuthHeaders(false),
    }, SEQUENCE_TRAIN_TIMEOUT_MS);
    return parseJson(res, 'No se pudo entrenar el modelo de señas dinámicas.');
  },

  predictSignSequence: async (frames) => {
    const res = await fetchWithTimeout(`${API_URL}/sign-sequences/predict`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ frames }),
    }, 15000);
    return parseJson(res, 'No se pudo reconocer la seña dinámica.');
  },

  train: async (algorithm = 'random_forest') => {
    const res = await fetchWithTimeout(`${API_URL}/train?algorithm=${encodeURIComponent(algorithm)}`, {
      method: 'POST',
      headers: getAuthHeaders(false),
    }, TRAIN_TIMEOUT_MS);
    return parseJson(res, 'No se pudo entrenar el modelo.');
  },

  trainModel: async (algorithm) => apiService.train(algorithm),

  startTrainingJob: async (algorithm) => {
    const res = await fetchWithTimeout(`${API_URL}/train/jobs?algorithm=${encodeURIComponent(algorithm)}`, { method: 'POST', headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo iniciar el entrenamiento.');
  },

  getTrainingJob: async (id) => {
    const res = await fetchWithTimeout(`${API_URL}/train/jobs/${encodeURIComponent(id)}`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo consultar el entrenamiento.');
  },

  getTrainingJobs: async () => {
    const res = await fetchWithTimeout(`${API_URL}/train/jobs`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo consultar los entrenamientos.');
  },

  getTrainingRuns: async (limit = 30) => {
    const res = await fetchWithTimeout(`${API_URL}/train/runs?limit=${encodeURIComponent(limit)}`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer el historial de entrenamientos.');
  },

  resetData: async () => {
    const res = await fetchWithTimeout(`${API_URL}/reset`, {
      method: 'DELETE',
      headers: getAuthHeaders(false),
    });
    return parseJson(res, 'No se pudieron borrar los datos.');
  },

  getModelStatus: async () => {
    const res = await fetchWithTimeout(`${API_URL}/model/status`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer el estado del modelo.');
  },

  getModelMetrics: async () => {
    const res = await fetchWithTimeout(`${API_URL}/model/metrics`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudieron leer las metricas del modelo.');
  },

  getActivitySummary: async () => {
    const res = await fetchWithTimeout(`${API_URL}/activity/summary`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer la actividad del sistema.');
  },

  getSessionStats: async () => {
    const res = await fetchWithTimeout(`${API_URL}/stats/session`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudieron leer las estadisticas de sesion.');
  },

  getModelStats: async () => {
    const res = await fetchWithTimeout(`${API_URL}/stats/model`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudieron leer las estadisticas del modelo.');
  },

  getDictionary: async () => {
    const res = await fetchWithTimeout(`${API_URL}/dictionary`, { headers: getAuthHeaders(false) });
    return parseJson(res, 'No se pudo leer el glosario entrenado.');
  },

  getDictionaryLabels: async () => {
    const res = await fetchWithTimeout(`${API_URL}/dictionary/labels`, { headers: getAuthHeaders(false) });
    const data = await parseJson(res, 'No se pudieron leer las senas entrenadas.');
    return data.labels || [];
  },

  correctGrammar: async (text) => {
    const res = await fetchWithTimeout(`${API_URL}/nlp/correct`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ text }),
    });
    return parseJson(res, 'No se pudo corregir la gramatica.');
  },

  getAIStatus: async () => {
    const res = await fetchWithTimeout(`${API_URL}/ai/status`, { headers: getAuthHeaders(false) }, 4000);
    return parseJson(res, 'No se pudo leer el estado IA.');
  },

  clearAIHistory: async () => {
    const res = await fetchWithTimeout(`${API_URL}/ai/history`, {
      method: 'DELETE',
      headers: getAuthHeaders(false),
    });
    return parseJson(res, 'No se pudo borrar la memoria del chat.');
  },

  getSystemMetrics: async () => {
    const res = await fetchWithTimeout(`${API_URL}/system/metrics`, { headers: getAuthHeaders(false) }, 5000);
    return parseJson(res, 'No se pudieron leer las metricas del sistema.');
  },

  getSettings: async () => {
    const res = await fetchWithTimeout(`${API_URL}/settings`, { headers: getAuthHeaders(false) }, 5000);
    return parseJson(res, 'No se pudieron leer los ajustes.');
  },

  updateSettings: async (settings) => {
    const res = await fetchWithTimeout(`${API_URL}/settings`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(settings),
    }, 8000);
    return parseJson(res, 'No se pudieron guardar los ajustes.');
  },

  chatAI: async ({ message, provider = 'auto', model = null, sessionId = 'default', profile = 'chat', context = '', useCache = true }) => {
    const res = await fetchWithTimeout(`${API_URL}/ai/chat`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        message,
        provider,
        model,
        session_id: sessionId,
        profile,
        context,
        use_cache: useCache,
      }),
    }, 30000);
    return parseJson(res, 'No se pudo obtener respuesta IA.');
  },

  correctSignPhrase: async ({ text, provider = 'auto', model = null, sessionId = 'default', context = '', useCache = true }) => {
    const res = await fetchWithTimeout(`${API_URL}/ai/sign-phrase`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        text,
        provider,
        model,
        session_id: sessionId,
        context,
        use_cache: useCache,
      }),
    }, 30000);
    return parseJson(res, 'No se pudo procesar la frase con IA.');
  },
};
