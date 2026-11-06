# 18 — ANÁLISIS DE CALIDAD FRONTEND
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. RESUMEN DEL FRONTEND

| Aspecto | Estado |
|---------|--------|
| Framework | React 19 + Vite 6 |
| Lenguaje | JavaScript (JSX) — sin TypeScript |
| Estilos | Tailwind CSS 4 + CSS personalizado |
| Estado global | Zustand (appStore, chatStore) |
| Animaciones | Framer Motion |
| Iconos | Lucide React |
| Gráficos | Recharts |
| Tests | Ninguno |
| Linting | ESLint configurado |

---

## 2. ANÁLISIS DE COMPONENTES

### 2.1 CameraPanel.jsx — COMPONENTE CRÍTICO
**Tamaño:** 1080 líneas, 54694 bytes — el archivo más grande del frontend

**Responsabilidades actuales (demasiadas):**
1. Gestión del ciclo de vida de la cámara WebRTC
2. Inicialización y uso de MediaPipe Hands
3. Predicción de señas vía WebSocket con reconexión automática
4. Captura de datos de entrenamiento
5. Modo Academia con gamificación (puntos, niveles, combos)
6. Buffer de palabras con auto-envío
7. Renderizado de canvas con landmarks y partículas
8. HUD técnico (FPS, tiempo de inferencia)
9. Subtítulos en tiempo real
10. Control de modos (IDLE, PREDICTING, CAPTURING, ACADEMY)

**Problemas específicos:**
- 25+ referencias (useRef) y 20+ estados (useState)
- 8 useEffect que pueden crear condiciones de carrera
- Lógica de negocio mezclada con renderizado

**Refactorización propuesta:**
```
CameraPanel.jsx (~150 líneas, solo UI)
├── hooks/usePredictionWebSocket.js (~120 líneas)
├── hooks/useMediaPipeHands.js (~80 líneas)
├── hooks/useSignBuffer.js (~60 líneas)
├── hooks/useAcademyMode.js (~80 líneas)
└── components/camera/
    ├── CameraCanvas.jsx (~80 líneas)
    ├── CameraHUD.jsx (~60 líneas)
    └── AcademyPanel.jsx (~100 líneas)
```

### 2.2 App.jsx — ORQUESTADOR PRINCIPAL
**Tamaño:** 544 líneas con 25+ useState

**Problemas:**
- Mezcla routing, auth, telemetría, métricas y estado de UI
- Prop drilling a múltiples niveles de profundidad
- Lógica de idioma y contraste duplicada entre App.jsx y Settings

**Mejora recomendada:**
Mover estado de sesión, configuración y métricas a stores de Zustand específicos:
```javascript
// stores/sessionStore.js
// stores/uiStore.js
// Reducir App.jsx a ~150 líneas
```

### 2.3 ChatPanel.jsx — BIEN IMPLEMENTADO
**Tamaño:** 24220 bytes

La implementación del chat con WebSocket, reconexión automática, historial de mensajes y soporte para múltiples providers está bien estructurada. Sin issues mayores.

### 2.4 LoginScreen.jsx — FUNCIONAL CON BUG DE SEGURIDAD
**Tamaño:** 10254 bytes

Bien implementado en general. El único problema crítico es el pre-relleno de credenciales (ya documentado en SEC-001/CODE-002).

Aspectos positivos:
- Verificación de estado del backend antes de mostrar el formulario
- Backoff exponencial para reintentos de health check (1s → 2s → 4s → max 30s)
- Manejo de errores con mensajes descriptivos

---

## 3. ANÁLISIS DE HOOKS

### 3.1 Hooks bien implementados

**useAuthSession.js** — Patrón correcto:
- Verificación del token existente en localStorage al montar
- Validación del token con el backend (getOperatorProfile)
- Cleanup con `cancelled` flag para evitar setState en componentes desmontados
- useMemo para estabilidad de referencia

**useApiStatus.js** — Polling inteligente:
- Polling cada 10s cuando online
- Polling cada 5s cuando offline (recuperación más rápida)
- Carga del estado del modelo al reconectar

**useIdleMode.js** — Bien pensado:
- Detecta inactividad y activa modo de ahorro
- Reseteable por cualquier interacción del usuario

### 3.2 Hooks con problemas

**useMediaPipeScripts.js** — Dependencia de CDN:
```javascript
await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js');
```
Sin versión fija. Sin fallback. Si el CDN falla, toda la funcionalidad de cámara cae.

---

## 4. ANÁLISIS DE ESTILOS (CSS/TAILWIND)

### 4.1 App.css (11010 bytes) — Estilos globales
El archivo define:
- Variables CSS para el sistema de design tokens
- Clases utilitarias (`.glass-panel`, `.gradient-text`, `.subtle-grid`)
- Estilos de scrollbar personalizados
- Animaciones CSS personalizadas

**Bien:** El sistema de tokens CSS está bien organizado con variables consistentes.

**Problema:** Mezcla clases de Tailwind con CSS personalizado sin convención clara. Algunas clases están duplicadas entre Tailwind y el CSS custom.

### 4.2 Temas implementados
El sistema soporta temas via `industryContext`:
- `general` (defecto)
- `hospital`
- `juridico`
- `educacion`
- `servicio`

Cada tema tiene colores de acento diferentes. Implementación básica pero funcional.

---

## 5. ANÁLISIS DEL STORE (ZUSTAND)

### 5.1 appStore.js
```javascript
const useAppStore = create(
  persist(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,    // Persistido en localStorage
      apiStatus: false,               // NO persistido
      modelStatus: null,              // NO persistido
      systemMetrics: null,            // NO persistido
      cameraTelemetry: {...},         // NO persistido
    }),
    { partialize: (state) => ({ settings: state.settings }) }
  )
);
```

**Bien:** Solo `settings` se persiste, el resto es estado efímero. Correcto.
**Bien:** `DEFAULT_SETTINGS` es consistente con `DEFAULT_APP_SETTINGS` en el backend.

**Problema:** Si el usuario actualiza settings en el frontend y el backend tiene valores diferentes, puede haber inconsistencia. `useBackendSettings.js` maneja la sincronización pero hay una ventana de discrepancia al arrancar.

### 5.2 chatStore.js
Estado del historial de chat. No revisado en detalle — presumiblemente funcional.

---

## 6. ANÁLISIS DE LA CAPA DE SERVICIO (api.js)

### 6.1 Patrones correctos

**fetchWithTimeout** con AbortController:
```javascript
const fetchWithTimeout = async (url, options = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
};
```
Implementación correcta. Evita requests que cuelgan indefinidamente.

**parseJson** centralizado:
```javascript
const parseJson = async (res, fallbackMessage) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || fallbackMessage);
  return data;
};
```
Buen patrón. Extrae mensajes de error del backend consistentemente.

### 6.2 Problemas en api.js

Funciones alias redundantes:
```javascript
predict: async (landmarks) => {...},
predictSign: async (landmarks) => apiService.predict(landmarks),  // Alias

captureSign: async (label, landmarks) => apiService.capture(label, landmarks),  // Alias
trainModel: async (algorithm) => apiService.train(algorithm),  // Alias
```

Estos aliases no documentados sugieren que el API cambió de nombre durante el desarrollo y se dejaron por compatibilidad sin limpiar.

---

## 7. DEUDA TÉCNICA FRONTEND — ESTIMACIÓN

| Tarea | Esfuerzo | Prioridad |
|-------|---------|-----------|
| Migrar a TypeScript | 20h | P2 |
| Refactorizar CameraPanel | 20h | P2 |
| Simplificar App.jsx | 15h | P2 |
| Agregar React Router | 8h | P3 |
| Eliminar tsparticles | 1h | P3 |
| Eliminar jspdf (si no se usa) | 30min | P3 |
| Selfhosting MediaPipe | 4h | P2 |
| Agregar aria-labels | 4h | P2 |
| Agregar tests con Vitest | 15h | P2 |
| Agregar E2E con Playwright | 8h | P3 |
| Limpiar aliases en api.js | 1h | P3 |
| **Total estimado** | **~97h** | |

---

## 8. CHECKLIST DE CALIDAD FRONTEND

| Criterio | Estado |
|----------|--------|
| Sin console.log en producción | PARCIAL (algunos presentes) |
| Sin dependencias no usadas | PARCIAL (jspdf sin confirmar) |
| Sin variables no usadas | DESCONOCIDO (requiere linter) |
| Componentes con propTypes o TypeScript | NO (JavaScript puro) |
| Manejo de errores en todos los fetch | PARCIAL |
| Loading states en todas las operaciones async | PARCIAL |
| Mensajes de error descriptivos | BUENO |
| Sin valores hardcodeados (URLs, configs) | MAYORMENTE OK |
| Responsive design | PARCIAL (clases sm: en algunos componentes) |
| Dark mode consistente | BUENO |
| Animaciones accesibles | NO (sin prefers-reduced-motion) |
