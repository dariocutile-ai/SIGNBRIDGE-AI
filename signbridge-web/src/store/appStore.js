import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { roleAllows } from '../utils/roles';

export const DEFAULT_SETTINGS = {
  confidence_threshold: 70,
  predict_interval: 120,
  hand_mode: 2,
  stable_window: 3,
  theme: 'general',
  high_contrast: false,
  language: 'es',
  font_size: 'normal',
  muted: false,
  tts_voice: 'female',
  tts_rate: 1,
  voice_enabled: true,
  ai_provider: 'auto',
  ai_model: '',
  offline_mode: false,
  idle_timeout: 60000,
  auto_send_buffer: true,
  show_landmarks: true,
  show_fps: false,
  log_predictions: true,
  local_inference: false,
};

export const useAppStore = create(
  persist(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,
      apiStatus: false,
      modelStatus: null,
      systemMetrics: null,
      cameraTelemetry: {
        active: false,
        hands: 0,
        confidence: 0,
        mode: 'IDLE',
        sampleCount: 0,
      },
      operatorRole: null, // 'viewer' | 'operator' | 'admin' | null (aún sin cargar)
      setOperatorRole: (operatorRole) => set({ operatorRole }),
      setSettings: (settings) => set({ settings: { ...get().settings, ...settings } }),
      replaceSettings: (settings) => set({ settings: { ...DEFAULT_SETTINGS, ...settings } }),
      setApiStatus: (apiStatus) => set({ apiStatus }),
      setModelStatus: (modelStatus) => set({ modelStatus }),
      setSystemMetrics: (systemMetrics) => set({ systemMetrics }),
      setCameraTelemetry: (cameraTelemetry) => set({ cameraTelemetry }),
    }),
    {
      name: 'signbridge-app-store',
      partialize: (state) => ({ settings: state.settings }),
    },
  ),
);


/** ¿Puede el operador actual ejecutar acciones de administración? (true si el rol aún no se conoce) */
export const useCanAdminister = () => useAppStore((state) => roleAllows(state.operatorRole, 'admin'));
