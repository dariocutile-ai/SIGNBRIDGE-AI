const RAW_API_BASE =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:8080';

const API_BASE = RAW_API_BASE.replace(/\/+$/, '');
const API_URL = `${API_BASE}/api`;
const TRAIN_TIMEOUT_MS = Number(import.meta.env.VITE_TRAIN_TIMEOUT_MS || 10 * 60 * 1000);

const getToken = () => localStorage.getItem('signbridge_token') || '';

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
    ...(token ? { Authorization: `Bearer ${token}`, 'X-SignBridge-Token': token } : {}),
  };
};

const parseJson = async (res, fallbackMessage) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || fallbackMessage);
  }
  return data;
};

const wsBase = () => API_BASE.replace(/^http/i, 'ws');

export const apiService = {
  checkStatus: async () => {
    try {
      const res = await fetchWithTimeout(`${API_URL}/health`, { cache: 'no-store' }, 2500);
      const data = await res.json().catch(() => ({}));
      return res.ok && data.status === 'Online';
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

  predict: async (landmarks) => {
    const res = await fetchWithTimeout(`${API_URL}/predict`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ landmarks }),
    });
    return parseJson(res, 'No se pudo ejecutar la prediccion.');
  },

  predictSign: async (landmarks) => apiService.predict(landmarks),

  createPredictSocket: () => new WebSocket(`${wsBase()}/api/ws/predict`),

  createAIChatSocket: () => {
    const token = encodeURIComponent(getToken());
    return new WebSocket(`${wsBase()}/api/ws/ai?token=${token}`);
  },

  createMetricsSocket: () => {
    const token = encodeURIComponent(getToken());
    return new WebSocket(`${wsBase()}/api/ws/metrics?token=${token}`);
  },

  capture: async (label, landmarks) => {
    const res = await fetchWithTimeout(`${API_URL}/capture`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ label, landmarks }),
    });
    return parseJson(res, 'No se pudo guardar la muestra.');
  },

  captureSign: async (label, landmarks) => apiService.capture(label, landmarks),

  train: async (algorithm = 'random_forest') => {
    const res = await fetchWithTimeout(`${API_URL}/train?algorithm=${encodeURIComponent(algorithm)}`, {
      method: 'POST',
      headers: getAuthHeaders(false),
    }, TRAIN_TIMEOUT_MS);
    return parseJson(res, 'No se pudo entrenar el modelo.');
  },

  trainModel: async (algorithm) => apiService.train(algorithm),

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
