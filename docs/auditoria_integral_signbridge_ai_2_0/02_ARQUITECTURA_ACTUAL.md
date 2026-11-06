# 02 — ARQUITECTURA ACTUAL
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. DESCRIPCIÓN GENERAL

SignBridge AI utiliza una arquitectura de dos procesos independientes comunicados por HTTP/WebSocket:

```
┌─────────────────────────────────────────────────────────────┐
│                     CLIENTE (Navegador)                     │
│                                                             │
│  signbridge-web (React + Vite + Tailwind, puerto 5173)     │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ CameraPanel  │  │  ChatPanel   │  │ Dashboard/Dict/  │  │
│  │ (MediaPipe   │  │  (WS AI)     │  │ Settings/Profile │  │
│  │  + Predict)  │  │              │  │ (lazy loaded)    │  │
│  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘  │
│         │                 │                    │            │
│  localStorage (JWT token, settings, onboarding)            │
│         │                 │                    │            │
│         └──────────────REST/WebSocket──────────┘            │
└─────────────────────────────────────────────────────────────┘
                            │
                    HTTP/WS (puerto 8080)
                            │
┌─────────────────────────────────────────────────────────────┐
│                  SERVIDOR (Python, puerto 8080)              │
│                                                             │
│  api_server.py (FastAPI, uvicorn)                           │
│                                                             │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │  Auth JWT   │  │  Rutas API   │  │  WebSockets      │   │
│  │  (HMAC-256) │  │  /api/*      │  │  /ws/predict     │   │
│  └──────┬──────┘  └──────┬───────┘  │  /ws/ai          │   │
│         │                │          │  /ws/metrics      │   │
│         │         ┌──────▼───────┐  └──────────────────┘   │
│         │         │  backend/    │                          │
│         │         │  ai/         │   ┌──────────────────┐   │
│         │         │  database/   │   │  ModelManager    │   │
│         │         │  services/   │   │  (train, backup) │   │
│         │         └──────────────┘   └──────────────────┘   │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │ predictor.py │  │ai_assistant  │  │  sqlite_store    │   │
│  │ (RF + TF)    │  │ (NLP legacy) │  │  (SQLite)        │   │
│  └──────────────┘  └──────────────┘  └──────────────────┘   │
│                                                             │
│  Archivos locales: modelo.pkl, datos_senas.csv, logs/       │
└─────────────────────────────────────────────────────────────┘
                            │
                    ┌───────▼──────┐
                    │  Proveedores  │
                    │  IA externos  │
                    │  Gemini/Groq  │
                    │  OpenRouter   │
                    └──────────────┘
```

---

## 2. CAPAS DE LA ARQUITECTURA ACTUAL

### Capa de Presentación (Frontend)
- **Tecnología:** React 19, Vite 8, Tailwind CSS 4, Framer Motion, Recharts
- **Estado global:** Zustand (appStore, chatStore) con persistencia parcial en localStorage
- **Comunicación:** fetch() con AbortController + WebSocket manual
- **Routing:** Routing manual con `useState` + `window.location.pathname` (sin React Router)

### Capa de API (Backend)
- **Tecnología:** FastAPI 0.100+, uvicorn, pydantic v2
- **Auth:** JWT HS256 con implementación dual (jose lib + implementación propia HMAC en Python stdlib)
- **Rate limiting:** slowapi (300/min predict, 60/min capture) — falla gracefully si no está instalado
- **CORS:** Orígenes hardcodeados + regex para localhost y Tauri

### Capa de Negocio (Backend)
- **ModelManager:** Entrenamiento completo, augmentación, validación, backup, versionado
- **SignPredictor:** Carga de modelos, inferencia, umbral de confianza
- **AIRouter:** Selección de proveedor IA con fallback y caché TTL
- **SettingsService:** Gestión de configuración con whitelist

### Capa de Infraestructura
- **Persistencia:** SQLite (signbridge.sqlite3) + CSV (datos_senas.csv) + archivos pickle
- **Logging:** Logs rotativos separados por dominio (ai.log, errors.log, performance.log, websockets.log, backend.log)
- **Versionado de modelos:** models_history/ con 24 versiones + SHA-256

---

## 3. FLUJO DE RECONOCIMIENTO (ACTUAL)

```
Cámara (WebRTC getUserMedia)
    │
    ▼
MediaPipe Hands (CDN externo, maxNumHands=2, complexity=0)
    │  onResults callback cada ~16ms
    ▼
Extracción de landmarks (21 puntos × 2 manos = 42 puntos × 3 coords = 126 valores)
    │  o solo 1 mano = 63 valores
    ▼
CameraPanel.jsx — Buffer de predicción (ventana estable de 3 frames)
    │  Cada ~120ms si modo PREDICTING
    ▼
WebSocket /api/ws/predict  (o REST /api/predict si WS falla)
    │
    ▼
api_server.py → predictor.predict(landmarks)
    │
    ▼
predictor.py:
  1. Validar longitud (63 o 126)
  2. Filtrar frames vacíos (menos de 10 valores != 0)
  3. Escalar con StandardScaler
  4. Inferencia: model.predict_proba() [sklearn] o model(features) [TF]
  5. Umbral 0.4: si max_prob > 0.4 → devolver predicción, sino None
    │
    ▼
CameraPanel — processPredictionResult()
  1. Buffer de predicciones estables (3 frames consecutivos iguales)
  2. Verificar tiempo desde última predicción igual (SIGN_REPEAT_DELAY_MS=900ms)
  3. Actualizar wordBuffer
  4. Activar auto-send por pausa (wordTimeoutRef)
    │
    ▼
App.jsx onSignDetected → ChatPanel/ChatLog
    │
    ▼ (opcional, si AI configurada)
AIRouter.generate() → Gemini/Groq/OpenRouter/offline
    │
    ▼
Respuesta mostrada al usuario
```

---

## 4. FLUJO DE AUTENTICACIÓN

```
Usuario ingresa usuario + PIN
    │
    ▼
LoginScreen.jsx → apiService.login()
    │  POST /api/auth/token (form-encoded)
    ▼
api_server.py authenticate_operator()
    │  Busca en OPERATORS dict hardcodeado
    │  Verifica password con bcrypt (si passlib disponible)
    ▼
create_access_token()
    │  JWT HS256 con 'sub': username
    │  Expira en 480 minutos (8 horas)
    ▼
Token devuelto al frontend
    │
    ▼
localStorage.setItem('signbridge_token', token)
    │
    ▼
getAuthHeaders() adjunta en cada request:
  Authorization: Bearer <token>
  X-SignBridge-Token: <token>
    │
    ▼
require_operator_token() en rutas protegidas
    │  Decodifica y verifica JWT
    │  Verifica que 'sub' esté en OPERATORS
    ▼
Acceso concedido o 401
```

**Problema de seguridad identificado:** El WebSocket `/ws/predict` NO pasa por `require_operator_token`. Permite inferencia sin autenticación.

---

## 5. FLUJO DE ENTRENAMIENTO

```
Usuario selecciona algoritmo en SettingsPanel/CameraPanel
    │
    ▼
POST /api/train?algorithm=random_forest (SIN AUTENTICACIÓN)
    │
    ▼
ModelManager.train_model()
  1. Leer datos_senas.csv
  2. Filtrar clases con < 5 muestras
  3. IsolationForest para detección de anomalías
  4. Augmentación: noise + scaling × 4 (⚠️ antes del split)
  5. StandardScaler.fit_transform()
  6. train_test_split(test_size=0.2, stratify)
  7. Entrenar modelo (RF/SVM/MLP/TF)
  8. Verificar degradación (< 5% aceptable)
  9. Crear backups + guardar artefactos
  10. Calcular SHA-256 de artefactos
  11. Guardar model_info.json
    │
    ▼
predictor.reload() — recarga en memoria
    │
    ▼
Respuesta con métricas al frontend
```

---

## 6. COMUNICACIÓN ENTRE COMPONENTES

### REST API
| Dirección | Método | Endpoint | Autenticación |
|-----------|--------|----------|---------------|
| Frontend → Backend | POST | /api/auth/token | No |
| Frontend → Backend | POST | /api/predict | JWT (Bearer) |
| Frontend → Backend | POST | /api/capture | JWT (Bearer) |
| Frontend → Backend | POST | /api/train | **NO** |
| Frontend → Backend | DELETE | /api/reset | **NO** |
| Frontend → Backend | GET | /api/model/status | No |
| Frontend → Backend | POST | /api/ai/chat | JWT (Bearer) |
| Frontend → Backend | GET | /api/settings | JWT (Bearer) |

### WebSocket
| Endpoint | Autenticación | Propósito |
|----------|---------------|-----------|
| /api/ws/predict | **NO** | Predicción en tiempo real |
| /api/ws/ai | Token en query param | Chat IA streaming |
| /api/ws/metrics | Token en query param | Métricas del sistema |

---

## 7. PROBLEMAS ARQUITECTÓNICOS IDENTIFICADOS

### ARCH-001: api_server.py monolítico (1281 líneas)
**Severidad:** BAJO | **Prioridad:** P3  
El archivo mezcla configuración, autenticación, rutas, lógica de negocio y utilidades. Ya existe `backend/api/routes/` pero la migración está incompleta — las rutas originales siguen en api_server.py además de estar en v2_router.

### ARCH-002: Duplicación de rutas
**Severidad:** BAJO | **Prioridad:** P3  
Muchas rutas existen duplicadas: `/auth/token` y `/api/auth/token`, `/predict` y `/api/predict`, etc. Crea confusión y mantenimiento doble.

### ARCH-003: Sin separación clara de dominio
**Severidad:** MEDIO | **Prioridad:** P2  
El reconocimiento de señas (computer vision + clasificación) está acoplado con el frontend (CameraPanel.jsx). No hay servicio de dominio separado para el pipeline de visión.

### ARCH-004: Routing manual en frontend
**Severidad:** BAJO | **Prioridad:** P3  
App.jsx usa `useState` + `window.location.pathname` en lugar de React Router. Los paneles se muestran como modales sobre la pantalla principal en lugar de rutas reales.

### ARCH-005: Dockerfile.api no copia backend/
**Severidad:** ALTO | **Prioridad:** P1  
El Dockerfile solo copia `api_server.py`, `ai_assistant.py`, `model_manager.py` y `predictor.py`. Al iniciar el contenedor, `from backend.ai.ai_cache import AICache` fallará con ImportError. El despliegue Docker está **roto**.

---

## 8. DIAGRAMA DE DEPENDENCIAS ENTRE MÓDULOS

```
api_server.py
  ├── predictor.py (SignPredictor)
  ├── model_manager.py (ModelManager)
  ├── ai_assistant.py (AINaturalLanguage) [legado]
  ├── backend.ai.ai_cache (AICache)
  ├── backend.ai.ai_router (AIRouter)
  │     ├── backend.ai.gemini_service (GeminiService)
  │     ├── backend.ai.groq_service (GroqService)
  │     ├── backend.ai.openrouter_service (OpenRouterService)
  │     ├── backend.ai.memory_manager (MemoryManager)
  │     ├── backend.ai.prompt_manager (PromptManager)
  │     └── backend.ai.ai_cache (AICache)
  ├── backend.ai.context_manager (SignContextManager)
  ├── backend.api.routes.system_routes (router)
  ├── backend.api.routes.v2_router (router)
  │     ├── backend.api.routes.auth_routes
  │     ├── backend.api.routes.ai_routes
  │     ├── backend.api.routes.dictionary_routes
  │     ├── backend.api.routes.model_routes
  │     ├── backend.api.routes.prediction_routes
  │     └── backend.api.routes.training_routes
  ├── backend.config.settings (SignBridgeSettings)
  ├── backend.database.sqlite_store (SQLiteStore)
  ├── backend.realtime.connection_manager (ConnectionManager)
  ├── backend.services.ai_service (AIService)
  ├── backend.services.metrics_service (MetricsService)
  ├── backend.services.settings_service (SettingsService)
  └── backend.utils.logging_config (configure_professional_logging)
```

---

## 9. PUNTOS ÚNICOS DE FALLO

| Componente | Fallo potencial | Impacto |
|------------|----------------|---------|
| modelo.pkl | Archivo corrupto o eliminado | Sin predicciones — sistema inutilizable |
| datos_senas.csv | Archivo corrupto | Sin posibilidad de reentrenamiento |
| MediaPipe CDN | Sin Internet | La cámara no arranca |
| api_server.py import | Error en cualquier import | Backend no arranca |
| JWT_SECRET_KEY | Variable no configurada | Sistema usa clave insegura |
| SQLite | Archivo bloqueado | Persistencia de detecciones falla |

---

## 10. EVALUACIÓN ARQUITECTÓNICA

| Criterio | Estado | Nota |
|----------|--------|------|
| Separación presentación/lógica | PARCIAL | Frontend mezcla UI y lógica de cámara en CameraPanel |
| Cohesión de módulos | MEDIA | backend/ bien organizado; api_server.py monolítico |
| Acoplamiento | ALTO | api_server.py depende de muchos módulos en el nivel raíz |
| Testabilidad | MEDIA | backend/ modular es testeable; rutas en api_server.py menos |
| Extensibilidad | MEDIA | AIRouter bien diseñado para añadir proveedores |
| Consistencia de interfaces | BAJA | Rutas duplicadas con y sin /api/ prefix |
| Manejo de errores | MEDIA | Bloques try/except presentes; algunos swallow silenciosamente |
| Contratos frontend/backend | BAJA | Sin OpenAPI validation en frontend; sin tipos TypeScript |
