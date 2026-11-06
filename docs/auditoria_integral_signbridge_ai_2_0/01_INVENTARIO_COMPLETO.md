# 01 — INVENTARIO COMPLETO DEL REPOSITORIO
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. ESTRUCTURA RAÍZ

```
detector de señas/
├── api_server.py           (46863 bytes — Backend FastAPI monolítico, entrypoint principal)
├── ai_assistant.py         (2090 bytes  — NLP legacy: AINaturalLanguage)
├── model_manager.py        (22508 bytes — Entrenamiento, backup, versionado de modelos)
├── predictor.py            (6887 bytes  — Inferencia: sklearn y TensorFlow)
├── requirements.txt        (324 bytes   — Dependencias Python)
├── datos_senas.csv         (4.31 MB     — Dataset principal: 2900 filas, 127 cols)
├── modelo.pkl              (11.64 MB    — Modelo activo: RandomForest 50 estimadores)
├── modelo.pkl.bak          (11.64 MB    — Backup estático del modelo)
├── modelo.keras            (0.92 MB     — Modelo TensorFlow Keras alternativo)
├── modelo.keras.bak        (0.92 MB     — Backup estático Keras)
├── scaler.pkl              (3.3 KB      — StandardScaler para 126 features)
├── scaler.pkl.bak          (3.3 KB      — Backup estático scaler)
├── model_info.json         (17202 bytes — Metadata del modelo activo)
├── model_info.json.bak     (17200 bytes — Backup estático metadata)
├── signbridge.sqlite3      (72 KB       — Base de datos operacional)
├── system_ai.log           (10855 bytes — Log de entrenamiento)
├── start.bat               (1565 bytes  — Script de inicio Windows)
├── start.sh                (1487 bytes  — Script de inicio Linux/Mac)
├── Dockerfile.api          (343 bytes   — Dockerfile para API)
├── docker-compose.yml      (764 bytes   — Compose con api + web)
├── backend.spec            (982 bytes   — PyInstaller spec para backend)
├── server.spec             (1013 bytes  — PyInstaller spec alternativo)
├── .env.example            (1053 bytes  — Plantilla de variables de entorno)
├── .gitignore              (750 bytes   — Git ignore)
├── README.md               (1665 bytes  — Documentación básica)
├── backend/                (Módulos Python organizados)
├── signbridge-web/         (Frontend React + Vite)
├── assets/senas/           (GIFs/PNGs de señas para glosario)
├── docs/                   (Documentación técnica)
├── logs/                   (Logs rotativos del backend)
├── models_history/         (24 versiones históricas de modelos)
├── no usar/                (Archivos deprecated)
├── tests/                  (Suite de pruebas Python)
├── tmp-backend-test-data/  (Datos temporales de pruebas)
├── tmp-backend-test-logs/  (Logs temporales de pruebas)
└── build/, dist/           (Artefactos de compilación Tauri)
```

---

## 2. BACKEND PYTHON

### 2.1 api_server.py — Entrypoint Principal
| Campo | Valor |
|-------|-------|
| Responsabilidad | Configuración de FastAPI, todas las rutas API, auth JWT, WebSockets |
| Líneas | 1281 |
| Estado | FUNCIONAL con defectos (código muerto, rutas duplicadas, seguridad) |
| Dependencias | FastAPI, uvicorn, jose, passlib, sklearn, pandas, numpy, tensorflow |

**Rutas registradas:**
- `POST /auth/token` y `/api/auth/token` — Login (duplicadas)
- `GET /auth/me` y `/api/auth/me` — Perfil operador (duplicadas)
- `GET /` , `/health`, `/api/health` — Estado del sistema (triplicadas)
- `GET /api/model/status` — Estado del modelo
- `GET /api/model/metrics` — Métricas del modelo
- `GET /api/activity/summary` — Resumen de actividad
- `GET /stats/session` y `/api/stats/session` — Estadísticas de sesión (duplicadas)
- `GET /stats/model` y `/api/stats/model` — Estadísticas del modelo (duplicadas)
- `GET /api/dictionary` — Glosario
- `GET /dictionary/labels` y `/api/dictionary/labels` — Etiquetas (duplicadas)
- `POST /predict` y `/api/predict` — Predicción REST (duplicadas, rate-limited 300/min)
- `WS /ws/predict` y `/api/ws/predict` — Predicción WebSocket (duplicadas)
- `POST /capture` y `/api/capture` — Captura de muestras (duplicadas, autenticada)
- `POST /train` y `/api/train` — Entrenamiento (duplicadas, **SIN autenticación**)
- `DELETE /reset` y `/api/reset` — Reset de datos (duplicadas, **SIN autenticación**)
- `POST /nlp/correct` y `/api/nlp/correct` — Corrección NLP (duplicadas)
- `GET /api/ai/status` — Estado de proveedores IA
- `POST /api/ai/chat` — Chat con IA
- `POST /api/ai/sign-phrase` — Corrección de frases de señas
- `POST /api/ai/buffer-phrase` — Procesar buffer de señas
- `WS /api/ws/ai` — Chat IA por WebSocket
- + Rutas delegadas a `system_router` (/api/settings, /api/system/metrics, /api/ws/metrics)
- + Rutas delegadas a `v2_router` (/api/v2/*)

**Problema detectado:** El código en líneas 937-1089 es INALCANZABLE (dead code tras `return`). Contiene implementación alternativa de entrenamiento RF básico y reglas NLP que nunca se ejecutan.

### 2.2 model_manager.py
| Campo | Valor |
|-------|-------|
| Responsabilidad | Entrenamiento, guardado, backup y versionado de modelos |
| Líneas | 509 |
| Estado | FUNCIONAL |
| Algoritmos | random_forest, svm, mlp, tensorflow |
| Problemas | Data augmentation antes del split (posible data leakage) |

### 2.3 predictor.py
| Campo | Valor |
|-------|-------|
| Responsabilidad | Carga y ejecución de inferencia sklearn/TensorFlow |
| Líneas | 187 |
| Estado | FUNCIONAL |
| Umbral de aceptación | 0.4 (40% de probabilidad) hardcodeado |
| Problemas | pickle.load sin verificación de hash; umbral sin calibrar |

### 2.4 ai_assistant.py
| Campo | Valor |
|-------|-------|
| Responsabilidad | Corrección gramatical NLP basada en reglas regex |
| Líneas | 47 |
| Estado | FUNCIONAL pero LEGADO |
| Uso | Solo llamado desde nlp_engine en /nlp/correct |
| Problema | Duplica funcionalidad de AIRouter offline; reglas muy limitadas |

---

## 3. MÓDULOS BACKEND/

### 3.1 backend/ai/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| ai_router.py | Selección de proveedor IA, fallback, caché | FUNCIONAL |
| ai_cache.py | Cache TTL en memoria | FUNCIONAL |
| gemini_service.py | Integración Google Gemini API | FUNCIONAL (requiere GEMINI_API_KEY) |
| groq_service.py | Integración Groq API | FUNCIONAL (requiere GROQ_API_KEY) |
| openrouter_service.py | Integración OpenRouter API | FUNCIONAL (requiere OPENROUTER_API_KEY) |
| prompt_manager.py | Gestión de perfiles de prompt | FUNCIONAL |
| memory_manager.py | Memoria conversacional en SQLite | FUNCIONAL |
| context_manager.py | Buffer de señas para activar IA por frase | FUNCIONAL |

### 3.2 backend/api/routes/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| auth_routes.py | Login y perfil de operador | FUNCIONAL — nota: /auth/me no valida token |
| ai_routes.py | Chat IA, corrección de señas | FUNCIONAL |
| dictionary_routes.py | Glosario de señas entrenadas | FUNCIONAL |
| model_routes.py | Estado y métricas del modelo | FUNCIONAL |
| prediction_routes.py | Predicción REST | FUNCIONAL |
| training_routes.py | Entrenamiento de modelos | FUNCIONAL |
| system_routes.py | Settings, métricas sistema, WS métricas | FUNCIONAL |
| v2_router.py | Agregador de todos los sub-routers v2 | FUNCIONAL |

**Problema:** Las rutas en `v2_router` (bajo `/api/v2/`) duplican rutas que ya existen directamente en `api_server.py`. Hay dos endpoints que hacen lo mismo (ej: `/api/predict` y `/api/v2/predict`).

### 3.3 backend/database/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| sqlite_store.py | CRUD SQLite para settings, métricas, sesiones, detecciones | FUNCIONAL |

**Tablas en producción:**
- `system_metrics`: 13 registros
- `app_settings`: 1 registro (configuración actual)
- `ai_messages`: 15 registros (memoria conversacional)
- `sessions`: 0 registros
- `detections`: 544 registros (predicciones guardadas)
- `conversations`: 0 registros

### 3.4 backend/services/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| settings_service.py | Lectura/escritura de settings con whitelist | FUNCIONAL |
| metrics_service.py | Snapshot de métricas del sistema | FUNCIONAL |
| ai_service.py | Fachada de AIRouter + SignContextManager | FUNCIONAL |

### 3.5 backend/config/ y backend/utils/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| settings.py | Dataclass de configuración central | FUNCIONAL |
| logging_config.py | Configuración de logs rotativos separados | FUNCIONAL |

---

## 4. FRONTEND

### 4.1 signbridge-web/src/
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| main.jsx | Punto de entrada React | FUNCIONAL |
| App.jsx (544 líneas) | Orquestador principal, routing, estado global | FUNCIONAL — grande |
| App.css (11010 bytes) | Estilos globales | FUNCIONAL |
| index.css | Variables CSS, reset | FUNCIONAL |

### 4.2 Componentes
| Componente | Tamaño | Responsabilidad | Estado |
|------------|--------|----------------|--------|
| CameraPanel.jsx | 54694 bytes, 1080 líneas | Cámara, MediaPipe, predicción, captura, academia | FUNCIONAL — MUY GRANDE |
| ChatPanel.jsx | 24220 bytes | Chat IA por WebSocket | FUNCIONAL |
| DashboardPanel.jsx | 12471 bytes | Métricas y estadísticas | FUNCIONAL |
| DictionaryPanel.jsx | 14660 bytes | Glosario de señas | FUNCIONAL |
| LoginScreen.jsx | 10254 bytes | Autenticación | FUNCIONAL — credenciales hardcodeadas |
| LandingPage.jsx | 7715 bytes | Página de bienvenida | FUNCIONAL |
| SettingsPanel.jsx | 8452 bytes | Configuración | FUNCIONAL |
| ResponsiveHeader.jsx | 10424 bytes | Cabecera adaptable | FUNCIONAL |
| OnboardingWizard.jsx | 4391 bytes | Asistente de bienvenida | FUNCIONAL |
| ProfilePanel.jsx | 3732 bytes | Perfil del operador | FUNCIONAL |
| InstallPrompt.jsx | 2892 bytes | Instalación PWA | FUNCIONAL |
| SignAvatar.jsx | 4970 bytes | Avatar visual de señas | FUNCIONAL |

### 4.3 Hooks
| Hook | Responsabilidad | Estado |
|------|----------------|--------|
| useAuthSession.js | Gestión de token JWT | FUNCIONAL |
| useApiStatus.js | Polling de estado del backend | FUNCIONAL |
| useMediaPipeScripts.js | Carga de CDN MediaPipe | FUNCIONAL — dependencia CDN |
| useBackendSettings.js | Sincronización de settings con backend | FUNCIONAL |
| useMetricsSocket.js | WebSocket de métricas en tiempo real | FUNCIONAL |
| useAIStreamingSocket.js | WebSocket de streaming IA | FUNCIONAL |
| useEmergencyDetection.js | Detección de palabras de emergencia | FUNCIONAL |
| useIdleMode.js | Modo inactivo automático | FUNCIONAL |

### 4.4 Services y Store
| Archivo | Responsabilidad | Estado |
|---------|----------------|--------|
| services/api.js | Cliente HTTP para todas las APIs | FUNCIONAL — duplicados (predict/predictSign, capture/captureSign, train/trainModel) |
| store/appStore.js | Estado global Zustand persistido | FUNCIONAL |
| store/chatStore.js | Estado del chat | FUNCIONAL |

---

## 5. DATOS Y MODELOS

### 5.1 Dataset Principal
| Atributo | Valor |
|----------|-------|
| Archivo | datos_senas.csv |
| Tamaño | 4.31 MB |
| Filas | 2900 (incluyendo header) |
| Columnas | 127 (1 clase + 126 features = 42 landmarks * 3 coordenadas) |
| Clases | 29 (A-Z + HOLA + AYUDA + Ñ) |
| Muestras por clase | 100 exactas (dataset perfectamente balanceado) |
| Formato | CSV con columna 'clase' + p0...p125 |
| Firmante conocido | 1 firmante (solo Adrian) — inferido de muestras |
| Versionamiento | Ninguno (archivo único mutable) |

### 5.2 Modelo Activo (RandomForest)
| Atributo | Valor |
|----------|-------|
| Archivo | modelo.pkl |
| Tamaño | 11.64 MB |
| Tipo | RandomForestClassifier sklearn |
| n_estimators | 50 |
| n_features_in_ | 126 |
| Clases | 29 |
| Accuracy reportada | 98.82% |
| Entrenado en | 2026-06-03 (21 segundos) |
| SHA-256 | Disponible en model_info.json |

### 5.3 Modelo TensorFlow Keras
| Atributo | Valor |
|----------|-------|
| Archivo | modelo.keras |
| Tamaño | 0.92 MB |
| Tipo | Sequential Dense (256→128→64→29) |
| Estado | Cargable como alternativa |
| SHA-256 | En model_info.json.bak — verificar consistencia |

### 5.4 Historial de Modelos
- 24 versiones en models_history/
- Primera versión: 2026-04-04
- Última versión: 2026-06-03
- Contenido de cada versión: modelo.pkl, scaler.pkl, model_info.json (y .keras si aplica)

---

## 6. PRUEBAS

| Archivo | Tipo | Tests | Estado |
|---------|------|-------|--------|
| tests/test_api_endpoints.py | Integración FastAPI | 4 tests | 4/4 PASSED |
| tests/test_backend_contracts.py | Unitario backend | 3 tests | 3/3 PASSED |
| **Total** | | **7 tests** | **7/7 PASSED** |

**Ausentes:**
- Tests de seguridad (auth bypass, SQL injection)
- Tests de WebSocket
- Tests de inferencia con modelos reales
- Tests de entrenamiento
- Tests frontend (Vitest)
- Tests E2E (Playwright)
- Tests de regresión de modelos

---

## 7. INFRAESTRUCTURA

### 7.1 Docker
| Componente | Estado |
|------------|--------|
| Dockerfile.api | Funcional — copia solo archivos raíz, no backend/ |
| docker-compose.yml | Funcional — JWT secret con default inseguro |
| Dockerfile.web | Existe en signbridge-web/ |

**Problema crítico:** El Dockerfile.api no copia el directorio `backend/`, por lo que el contenedor Docker fallaría al importar los módulos de backend.

### 7.2 Scripts de Arranque
| Script | Estado |
|--------|--------|
| start.bat | Funcional en Windows |
| start.sh | Funcional en Linux/Mac |

### 7.3 CI/CD
- **No existe pipeline CI/CD** (GitHub Actions, GitLab CI u otro)
- Solo 2 commits en el repositorio Git

---

## 8. DOCUMENTACIÓN

| Archivo | Estado |
|---------|--------|
| README.md | Básico, muestra credenciales en texto claro |
| docs/ARCHITECTURE_MODERNIZATION.md | Útil, describe la migración actual |
| docs/auditoria_integral_signbridge_ai_2_0/ | Este directorio (creado en la auditoría) |

---

## 9. ARCHIVOS CANDIDATOS A REVISIÓN O ELIMINACIÓN

| Archivo/Directorio | Clasificación | Razón |
|--------------------|---------------|-------|
| api_server.py L937-1089 | Código muerto confirmado | Inalcanzable tras return |
| modelo.pkl.bak | Candidato a eliminación | Cubierto por models_history/ |
| modelo.keras.bak | Candidato a eliminación | Cubierto por models_history/ |
| scaler.pkl.bak | Candidato a eliminación | Cubierto por models_history/ |
| model_info.json.bak | Candidato a eliminación | Cubierto por models_history/ |
| ai_assistant.py | Conservar y refactorizar | Legado pero en uso; lógica trasladable a AIRouter |
| backend.spec | Pendiente de verificación | ¿Sigue siendo necesario para distribución? |
| server.spec | Pendiente de verificación | Idem |
| no usar/ | Candidato a eliminación | Nombre indica desuso |
| tmp-backend-test-data/ | Candidato a eliminación | Temporal sin limpiar |
| tmp-backend-test-logs/ | Candidato a eliminación | Temporal sin limpiar |
| __pycache__/ | Ignorable | Generado automáticamente |
