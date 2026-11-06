# 15 — HOJA DE RUTA DE MODERNIZACIÓN (SIGNBRIDGE AI 2.0)
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. VISIÓN DE SIGNBRIDGE AI 2.0

**Objetivo:** Convertir SignBridge AI de un prototipo funcional en un sistema de accesibilidad de nivel profesional, seguro, reproducible, accesible y listo para uso en contextos reales (educativos, médicos, legales).

---

## 2. FASES DE MODERNIZACIÓN

### FASE 0: CORRECCIONES DE SEGURIDAD URGENTES
**Duración estimada:** 1 semana  
**Prerrequisito:** Antes de cualquier otra fase

| # | Tarea | Archivo | Esfuerzo |
|---|-------|---------|---------|
| 0.1 | Eliminar credenciales hardcodeadas de api_server.py y LoginScreen.jsx | api_server.py:166-168, LoginScreen.jsx:19-20 | 2h |
| 0.2 | Hacer JWT_SECRET_KEY obligatoria (sin default inseguro) | api_server.py:159 | 30min |
| 0.3 | Agregar autenticación a /train y /reset | api_server.py:907, 1029 | 1h |
| 0.4 | Corregir Dockerfile (agregar COPY backend/) | Dockerfile.api | 30min |
| 0.5 | Crear script de generación de hash bcrypt para credenciales | Nuevo: setup_credentials.py | 2h |
| 0.6 | Actualizar README para eliminar credenciales | README.md | 30min |
| 0.7 | Crear archivo .env de ejemplo actualizado | .env.example | 30min |

**Criterio de éxito:** Todos los tests de seguridad en `test_security_audit.py` pasan.

---

### FASE 1: ESTABILIZACIÓN Y CALIDAD DE CÓDIGO
**Duración estimada:** 2-3 semanas

| # | Tarea | Archivo | Esfuerzo |
|---|-------|---------|---------|
| 1.1 | Eliminar código muerto (L937-1089) en api_server.py | api_server.py | 30min |
| 1.2 | Implementar verificación SHA-256 antes de pickle.load | predictor.py | 2h |
| 1.3 | Agregar autenticación a /ws/predict | api_server.py:835 | 1h |
| 1.4 | Corregir data leakage: split antes de augmentación | model_manager.py:395-407 | 3h |
| 1.5 | Normalizar landmarks relativo a muñeca | model_manager.py + predictor.py | 4h |
| 1.6 | Agregar validación de tipos en SettingsService | settings_service.py | 2h |
| 1.7 | Reemplazar datetime.utcnow() deprecated | api_server.py | 30min |
| 1.8 | Eliminar backups .bak estáticos redundantes | varios | 1h |
| 1.9 | Mover system_ai.log a logs/ | model_manager.py | 30min |
| 1.10 | Configurar ruff/flake8 para linting automático | pyproject.toml (nuevo) | 1h |
| 1.11 | Agregar pylance/mypy para type checking básico | requirements-dev.txt | 2h |

---

### FASE 2: SUITE DE PRUEBAS COMPLETA
**Duración estimada:** 2-3 semanas

| # | Tarea | Archivo | Esfuerzo |
|---|-------|---------|---------|
| 2.1 | Crear tests de seguridad (detecta SEC-003, SEC-002) | tests/test_security_audit.py | 2h |
| 2.2 | Tests completos de predictor.py | tests/unit/test_predictor.py | 4h |
| 2.3 | Tests completos de model_manager.py | tests/unit/test_model_manager.py | 6h |
| 2.4 | Tests de autenticación JWT | tests/integration/test_auth.py | 3h |
| 2.5 | Tests de WebSocket predict y AI | tests/integration/test_websockets.py | 4h |
| 2.6 | Tests de regresión de accuracy del modelo | tests/regression/test_model_regression.py | 2h |
| 2.7 | Configurar pytest-cov con objetivo 70% | setup.cfg | 1h |
| 2.8 | Configurar GitHub Actions CI | .github/workflows/ci.yml | 2h |
| 2.9 | Agregar Vitest para tests de componentes React | signbridge-web/ | 8h |

---

### FASE 3: MEJORA DEL MODELO DE IA
**Duración estimada:** 3-4 semanas

| # | Tarea | Descripción | Esfuerzo |
|---|-------|-------------|---------|
| 3.1 | Recolección de datos multi-firmante | 5+ firmantes, 50+ muestras cada uno | 20h+ |
| 3.2 | Evaluación LOSO (Leave-One-Signer-Out) | Script de validación cruzada por firmante | 4h |
| 3.3 | Implementar OOD detection con entropía | predictor.py | 2h |
| 3.4 | Calibración de umbral de confianza con datos reales | Análisis de detections en SQLite | 2h |
| 3.5 | Migración a ONNX Runtime | Reemplazar pickle.load por ort.InferenceSession | 8h |
| 3.6 | Agregar metadata de captura al CSV | CameraPanel.jsx + /api/capture | 3h |
| 3.7 | Agregar hash del CSV a model_info.json | model_manager.py | 1h |
| 3.8 | Implementar drift detection básico | metrics_service.py | 4h |

---

### FASE 4: MODERNIZACIÓN DEL BACKEND
**Duración estimada:** 2-3 semanas

| # | Tarea | Descripción | Esfuerzo |
|---|-------|-------------|---------|
| 4.1 | Crear función create_app() en api_server.py | Separar configuración de aplicación | 4h |
| 4.2 | Eliminar rutas duplicadas (/predict y /api/predict) | Consolidar en /api/* | 4h |
| 4.3 | Completar migración a backend/api/routes/ | Mover todas las rutas restantes | 8h |
| 4.4 | Agregar WAL mode a SQLite | sqlite_store.py | 30min |
| 4.5 | Entrenamiento asíncrono (ThreadPoolExecutor) | api_server.py | 3h |
| 4.6 | Agregar backup de datos_senas.csv a models_history/ | model_manager.py | 2h |
| 4.7 | Implementar rate limit para /train y /reset | api_server.py | 1h |
| 4.8 | Agregar registro de experimentos (MLflow local) | model_manager.py | 4h |
| 4.9 | Agregar endpoint para listar versiones históricas | Nuevo: /api/models/history | 3h |
| 4.10 | Agregar endpoint para seleccionar versión | Nuevo: /api/models/rollback | 3h |

---

### FASE 5: MODERNIZACIÓN DEL FRONTEND
**Duración estimada:** 2-3 semanas

| # | Tarea | Descripción | Esfuerzo |
|---|-------|-------------|---------|
| 5.1 | Eliminar tsparticles (150KB) o hacerlo lazy | package.json | 1h |
| 5.2 | Verificar y eliminar jspdf si no se usa | package.json | 30min |
| 5.3 | Selfhosting de MediaPipe (eliminar dependencia CDN) | package.json + useMediaPipeScripts.js | 4h |
| 5.4 | Migrar a React Router para navegación real | App.jsx | 8h |
| 5.5 | Refactorizar CameraPanel en hooks y componentes más pequeños | CameraPanel.jsx | 20h |
| 5.6 | Migrar a TypeScript progresivamente | Empezar por api.ts y stores | 20h |
| 5.7 | Agregar aria-label a todos los controles de icono | Todos los componentes | 4h |
| 5.8 | Implementar prefers-reduced-motion | App.css + Framer Motion | 2h |
| 5.9 | Panel de progreso de captura por clase | Nuevo componente | 4h |
| 5.10 | Persistir progreso de academia en SQLite | SQLiteStore + CameraPanel | 3h |
| 5.11 | Eliminar alias duplicados en api.js | api.js | 1h |

---

### FASE 6: ACCESIBILIDAD Y UX
**Duración estimada:** 2-3 semanas

| # | Tarea | Descripción | Esfuerzo |
|---|-------|-------------|---------|
| 6.1 | Auditoría formal con axe-core | Instalar y ejecutar axe en todos los componentes | 4h |
| 6.2 | Corrección de problemas WCAG 2.2 AA | Basado en resultados de axe | 10h |
| 6.3 | Verificación de contraste de colores | WebAIM Contrast Checker | 2h |
| 6.4 | Testing de navegación por teclado | Manual + automatizado | 4h |
| 6.5 | Guía de usuario dentro de la app | Onboarding mejorado | 4h |
| 6.6 | Modo de usuario final simplificado | Nueva vista para persona sorda | 20h |

---

### FASE 7: DOCUMENTACIÓN COMPLETA
**Duración estimada:** 1-2 semanas

| # | Tarea | Descripción | Esfuerzo |
|---|-------|-------------|---------|
| 7.1 | README.md completo y actualizado | Sin credenciales, con guía clara | 3h |
| 7.2 | docs/API.md con todos los endpoints | Usando OpenAPI como base | 4h |
| 7.3 | docs/GUIA_USUARIO.md | Flujo completo desde captura hasta uso | 4h |
| 7.4 | docs/SEGURIDAD.md | Configuración segura del sistema | 2h |
| 7.5 | docs/PRIVACIDAD.md | Política de privacidad y datos | 3h |
| 7.6 | docs/MODELOS.md | Cómo entrenar, evaluar y gestionar modelos | 3h |
| 7.7 | LICENSE | Seleccionar y agregar licencia | 30min |
| 7.8 | CHANGELOG.md | Documentar todas las versiones | 2h |
| 7.9 | CONTRIBUTING.md | Guía para contribuidores | 2h |

---

## 3. ARQUITECTURA OBJETIVO PARA v2.0

```
signbridge-ai-2.0/
│
├── api_server.py              ← Wrapper: create_app() + uvicorn main
│
├── backend/
│   ├── __init__.py
│   ├── app.py                 ← create_app() centralizado
│   ├── config/
│   │   ├── settings.py        ← Config central con validación
│   │   └── security.py        ← JWT, bcrypt, credenciales
│   ├── api/
│   │   └── routes/            ← Una ruta por dominio
│   │       ├── auth_routes.py
│   │       ├── prediction_routes.py
│   │       ├── capture_routes.py
│   │       ├── training_routes.py
│   │       ├── model_routes.py
│   │       ├── ai_routes.py
│   │       ├── dictionary_routes.py
│   │       └── system_routes.py
│   ├── ai/
│   │   ├── ai_router.py
│   │   ├── ai_cache.py
│   │   ├── context_manager.py
│   │   ├── memory_manager.py
│   │   ├── prompt_manager.py
│   │   ├── gemini_service.py
│   │   ├── groq_service.py
│   │   └── openrouter_service.py
│   ├── ml/                    ← NUEVO: módulo ML separado
│   │   ├── predictor.py       ← Ahora verifica hash + ONNX
│   │   ├── model_manager.py   ← Sin data leakage
│   │   └── drift_detector.py  ← NUEVO
│   ├── database/
│   │   └── sqlite_store.py    ← + WAL mode + índices
│   ├── realtime/
│   │   └── connection_manager.py
│   ├── services/
│   │   ├── settings_service.py
│   │   ├── metrics_service.py
│   │   └── ai_service.py
│   └── utils/
│       ├── logging_config.py
│       └── integrity.py       ← NUEVO: verificación SHA-256
│
├── signbridge-web/            ← React + TypeScript + Vite
│   └── src/
│       ├── types/             ← NUEVO: tipos TypeScript
│       ├── components/        ← Componentes más pequeños
│       ├── hooks/             ← Hooks extraídos de CameraPanel
│       ├── services/          ← api.ts con tipos
│       ├── store/             ← Zustand stores
│       └── utils/
│
├── data/                      ← NUEVO: separar datos del código
│   ├── datasets/              ← datos_senas.csv
│   └── models/                ← modelo.pkl, scaler.pkl
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── regression/
│   └── e2e/
│
├── docs/
│   ├── auditoria_integral_signbridge_ai_2_0/  ← Esta auditoría
│   ├── API.md
│   ├── GUIA_USUARIO.md
│   ├── SEGURIDAD.md
│   ├── PRIVACIDAD.md
│   └── MODELOS.md
│
├── .github/
│   └── workflows/
│       └── ci.yml
│
├── requirements.txt           ← Sin TensorFlow
├── requirements-tensorflow.txt← TF separado
├── requirements-dev.txt       ← Herramientas de desarrollo
├── pyproject.toml             ← ruff, pytest config
├── .env.example
├── Dockerfile.api             ← Corregido
├── docker-compose.yml         ← Seguro
├── start.bat / start.sh       ← Con health check
├── README.md                  ← Sin credenciales
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```

---

## 4. MÉTRICAS DE ÉXITO PARA v2.0

| Métrica | Actual | Objetivo v2.0 |
|---------|--------|--------------|
| Tests pasando | 7/7 | 100+ tests / 100% |
| Cobertura de tests | <15% | >75% |
| Vulnerabilidades críticas | 3 | 0 |
| Líneas en api_server.py | 1281 | <200 (wrapper) |
| Líneas en CameraPanel.jsx | 1080 | <300 |
| Accuracy del modelo (multi-firmante) | Desconocida | >85% |
| Latencia de inferencia | ~10ms | <8ms |
| Tamaño de bundle JS | ~345KB | <200KB |
| Documentos de API | 0 | 9 |
| Estrellas WCAG 2.2 | 0 evaluadas | AA certificado |

---

## 5. ESTIMACIÓN DE ESFUERZO TOTAL

| Fase | Duración | Personas | Esfuerzo total |
|------|---------|---------|---------------|
| Fase 0: Seguridad urgente | 1 semana | 1 | ~7h |
| Fase 1: Estabilización código | 2-3 semanas | 1 | ~20h |
| Fase 2: Suite de pruebas | 2-3 semanas | 1-2 | ~35h |
| Fase 3: Mejora IA | 3-4 semanas | 1-2 | ~45h+ (datos requieren tiempo) |
| Fase 4: Modernización backend | 2-3 semanas | 1 | ~30h |
| Fase 5: Modernización frontend | 2-3 semanas | 1-2 | ~65h |
| Fase 6: Accesibilidad | 2-3 semanas | 1 | ~44h |
| Fase 7: Documentación | 1-2 semanas | 1 | ~23h |
| **Total** | **15-22 semanas** | **1-2** | **~270h** |

**Nota:** El esfuerzo de la Fase 3 depende principalmente de la recolección de datos de múltiples firmantes, que es un proceso humano que puede tomar semanas.

---

## 6. ORDEN DE IMPLEMENTACIÓN RECOMENDADO

```
SEMANA 1-2:   Fase 0 (Seguridad) + Fase 1 (Calidad básica)
SEMANA 3-5:   Fase 2 (Pruebas) + Fase 4 (Backend)
SEMANA 6-9:   Fase 3 (IA) — recolección de datos en paralelo
SEMANA 10-13: Fase 5 (Frontend) + Fase 6 (Accesibilidad)
SEMANA 14-16: Fase 7 (Documentación) + Release v2.0
```
