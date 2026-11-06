// ============================================================
// Constantes compartidas del módulo de cámara y detección
// Extraídas de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================

export const CAMERA_WIDTH = 640;
export const CAMERA_HEIGHT = 480;
export const HOLISTIC_FRAME_INTERVAL_MS = 66;
export const PREDICT_INTERVAL_MS = 120;
export const UI_UPDATE_INTERVAL_MS = 100;
export const SEQUENCE_SAMPLE_INTERVAL_MS = 66;
export const MIN_SEQUENCE_DURATION_MS = 700;
export const MAX_SEQUENCE_DURATION_MS = 8000;
export const MIN_SEQUENCE_FRAMES = 12;
export const MAX_SEQUENCE_FRAMES = 120;
export const HAND_FEATURE_COUNT = 126;
export const POSE_FEATURE_OFFSET = 126;
export const POSE_POINT_COUNT = 33;
export const FACE_FEATURE_OFFSET = 225;
export const BLENDSHAPE_FEATURE_OFFSET = 1659;
export const FRAME_FEATURE_COUNT = 1711;
export const STABLE_PREDICTION_WINDOW = 3;
export const SIGN_REPEAT_DELAY_MS = 900;
export const EMPTY_HAND_RESET_MS = 250;
export const WS_RECONNECT_BASE_MS = 1200;
export const WS_RECONNECT_MAX_MS = 8000;

