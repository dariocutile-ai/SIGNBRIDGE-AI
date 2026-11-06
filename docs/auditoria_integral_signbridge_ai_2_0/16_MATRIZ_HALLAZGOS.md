# 16 — MATRIZ CONSOLIDADA DE HALLAZGOS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## INSTRUCCIONES DE USO

Esta matriz consolida TODOS los hallazgos de la auditoría en una única tabla de referencia.
Los hallazgos están ordenados por prioridad (P0 → P3) y dentro de cada prioridad, por severidad.

**Leyenda de severidad:**
- CRITICO: Riesgo inmediato de daño o falla completa del sistema
- ALTO: Riesgo significativo que debe corregirse antes del próximo release
- MEDIO: Riesgo moderado que debe incluirse en la próxima iteración
- BAJO: Deuda técnica o mejora de calidad

**Leyenda de categoría:**
- SEC: Seguridad
- AI: Inteligencia Artificial / ML
- CODE: Calidad de código
- ARCH: Arquitectura
- DB: Base de datos
- TEST: Pruebas
- MLOPS: MLOps / Gobierno de datos
- PERF: Rendimiento
- INFRA: Infraestructura / DevOps
- PRIV: Privacidad / Ética
- ACC: Accesibilidad
- DOC: Documentación
- DEP: Dependencias

---

## MATRIZ COMPLETA DE HALLAZGOS

| ID | Categoría | Título | Severidad | Prioridad | Archivo / Ubicación | Acción requerida | Esfuerzo |
|----|-----------|--------|-----------|-----------|---------------------|-----------------|---------|
| SEC-001 | SEC | Credenciales hardcodeadas (admin/[REDACTADO: credencial expuesta]) | CRITICO | P0 | api_server.py:166-168, LoginScreen.jsx:19-20, README.md | Mover a .env con hashes bcrypt; limpiar LoginScreen y README | 2h |
| SEC-002 | SEC | JWT_SECRET_KEY con default público | CRITICO | P0 | api_server.py:159, docker-compose.yml | Eliminar default; hacer variable obligatoria con validación | 30min |
| SEC-003 | SEC | /train y /reset sin autenticación | CRITICO | P0 | api_server.py:907-908, 1029-1030 | Agregar Depends(require_operator_token) | 1h |
| INFRA-001 | INFRA | Dockerfile sin COPY backend/ (roto) | CRITICO | P0 | Dockerfile.api | Agregar COPY backend/ ./backend/ | 30min |
| AI-001 | AI | pickle.load sin verificación de hash SHA-256 | ALTO | P1 | predictor.py:96 | Verificar hash antes de cargar; migrar a ONNX | 2h |
| AI-002 | AI | Data leakage: augmentación antes del split | ALTO | P1 | model_manager.py:395-407 | Split primero, augmentar solo X_train | 3h |
| AI-003 | AI | Accuracy 98.82% sobreestimada (1 firmante) | ALTO | P1 | model_info.json | Recolectar datos multi-firmante; LOSO evaluation | 20h+ |
| CODE-001 | CODE | Código muerto inalcanzable L937-1089 | ALTO | P1 | api_server.py:937-1089 | Eliminar código muerto tras return | 30min |
| CODE-002 | CODE | Credenciales como valores default en useState | ALTO | P1 | LoginScreen.jsx:19-20 | Eliminar valores por defecto | 10min |
| INFRA-004 | INFRA | datos_senas.csv sin backup automático | ALTO | P1 | model_manager.py | Agregar CSV a models_history/ backup | 2h |
| PRIV-001 | PRIV | Sin política de privacidad formal | ALTO | P1 | (falta) | Crear docs/PRIVACIDAD.md | 4h |
| PRIV-002 | PRIV | Mensajes de chat a APIs externas sin consentimiento | ALTO | P1 | ai_router.py | Mostrar proveedor activo; consentimiento explícito | 3h |
| SEC-004 | SEC | Token JWT en localStorage (XSS vulnerable) | MEDIO | P2 | useAuthSession.js:5 | Evaluar HttpOnly cookie | 4h |
| SEC-005 | SEC | WebSocket /ws/predict sin autenticación | MEDIO | P2 | api_server.py:835 | Agregar token en query param como /ws/ai | 1h |
| SEC-006 | SEC | Rate limiting silenciosamente deshabilitado si slowapi falta | MEDIO | P2 | api_server.py:175-187 | Hacer slowapi obligatoria o agregar advertencia | 30min |
| SEC-007 | SEC | Sin validación de tipos en SettingsService | MEDIO | P2 | settings_service.py:43 | Agregar validación de tipos y rangos | 2h |
| AI-004 | AI | Sin detección de señas desconocidas (OOD) | MEDIO | P2 | predictor.py:151 | Implementar OOD con entropía | 2h |
| AI-006 | AI | MediaPipe cargado desde CDN externo | MEDIO | P2 | useMediaPipeScripts.js | Selfhosting o bundling local | 4h |
| AI-009 | AI | Sin normalización relativa de landmarks | MEDIO | P2 | model_manager.py, predictor.py | Normalizar relativo a muñeca (landmark 0) | 4h |
| CODE-003 | CODE | Implementación JWT duplicada (manual + python-jose) | MEDIO | P2 | api_server.py:228-287 | Hacer python-jose obligatoria, eliminar fallback | 2h |
| CODE-008 | CODE | CameraPanel.jsx con 1080 líneas | MEDIO | P2 | CameraPanel.jsx | Extraer hooks: usePredictionWS, useSignBuffer, useAcademyMode | 20h |
| CODE-009 | CODE | App.jsx con 25+ estados y 544 líneas | MEDIO | P2 | App.jsx | Refactorizar con Context o slices de Zustand | 15h |
| TEST-001 | TEST | Solo 7 tests — cobertura <15% | MEDIO | P2 | tests/ | Agregar suite completa: 100+ tests | 40h |
| TEST-002 | TEST | Sin tests de seguridad automatizados | MEDIO | P2 | (falta) | Crear test_security_audit.py | 2h |
| MLOPS-001 | MLOPS | Sin hash del CSV en model_info.json | ALTO | P1 | model_manager.py | Agregar csv_sha256 al metadata | 1h |
| MLOPS-004 | MLOPS | Sin registro de experimentos | MEDIO | P2 | (falta) | Integrar MLflow ligero | 4h |
| MLOPS-005 | MLOPS | Sin drift detection | MEDIO | P2 | (falta) | Monitoreo de confianza promedio | 4h |
| MLOPS-006 | MLOPS | Sin metadata de captura en CSV | MEDIO | P2 | datos_senas.csv | Agregar timestamp, operador, sesión por fila | 4h |
| MLOPS-007 | MLOPS | Sin CI/CD para modelos | MEDIO | P2 | (falta) | GitHub Actions | 8h |
| DB-001 | DB | SQLite sin WAL mode | BAJO | P3 | sqlite_store.py | PRAGMA journal_mode=WAL | 30min |
| DB-004 | DB | Escritura dual en SQLite y CSV para predicciones | BAJO | P3 | api_server.py:575-598 | Eliminar log CSV, usar solo SQLite | 1h |
| PERF-001 | PERF | Entrenamiento bloquea hilo principal | MEDIO | P2 | api_server.py:907 | ThreadPoolExecutor asíncrono | 2h |
| PERF-003 | PERF | tsparticles pesado (~150KB) | BAJO | P3 | package.json | Eliminar o lazy load | 1h |
| PERF-005 | PERF | Sin rate limit para /train y /reset | MEDIO | P2 | api_server.py | Agregar límite (5/min) | 30min |
| INFRA-003 | INFRA | Sin CI/CD | ALTO | P2 | (falta) | GitHub Actions básico | 8h |
| INFRA-005 | INFRA | SQLite sin backup automático | MEDIO | P2 | (falta) | Script de backup diario | 2h |
| PRIV-003 | PRIV | Chat almacenado sin cifrado | MEDIO | P2 | signbridge.sqlite3 | SQLCipher o cifrado de campo | 8h |
| PRIV-004 | PRIV | Landmarks sin política de retención | MEDIO | P2 | datos_senas.csv | Documentar política; agregar consentimiento | 3h |
| ACC-001 | ACC | Sistema para operadores, no para usuarios finales | MEDIO | P2 | (diseño) | Modo usuario final simplificado | 20h |
| ACC-002 | ACC | Iconos sin aria-label | MEDIO | P2 | Múltiples componentes | Agregar aria-label a todos los botones icono | 4h |
| ACC-004 | ACC | Sin prefers-reduced-motion | MEDIO | P2 | App.css, framer-motion | Respetar preferencia del sistema | 2h |
| DOC-001 | DOC | Credenciales en README.md | CRITICO | P0 | README.md | Eliminar inmediatamente | 30min |
| DOC-002 | DOC | Sin política de privacidad | ALTO | P1 | (falta) | Crear docs/PRIVACIDAD.md | 4h |
| CODE-006 | CODE | datetime.utcnow() deprecated | BAJO | P3 | api_server.py:258, 265 | Reemplazar con datetime.now(timezone.utc) | 30min |
| CODE-005 | CODE | Rutas duplicadas /predict y /api/predict | BAJO | P3 | api_server.py | Consolidar en /api/* | 4h |
| CODE-010 | CODE | Funciones alias duplicadas en api.js | BAJO | P3 | api.js | Eliminar aliases innecesarios | 1h |
| CODE-011 | CODE | Routing manual sin React Router | BAJO | P3 | App.jsx | Migrar a React Router v6 | 8h |
| ARCH-001 | ARCH | api_server.py monolítico (1281 líneas) | BAJO | P3 | api_server.py | Migrar a create_app() | 4h |
| ARCH-002 | ARCH | Rutas duplicadas con y sin /api/ prefix | BAJO | P3 | api_server.py | Consolidar prefijo /api/ | 4h |
| ARCH-005 | ARCH | Dockerfile sin backend/ | CRITICO | P0 | Dockerfile.api | Ya en INFRA-001 | — |
| MLOPS-003 | MLOPS | Sin límite de versiones históricas | BAJO | P3 | model_manager.py | Cleanup de versiones >30 días | 1h |
| MLOPS-010 | MLOPS | Sin endpoint para gestionar versiones | BAJO | P3 | (falta) | /api/models/history y /rollback | 4h |
| AI-005 | AI | Señas dinámicas (J, Z, Ñ) tratadas como estáticas | BAJO | P3 | CameraPanel.jsx | Pipeline temporal (secuencia de frames) | 30h+ |
| AI-007 | AI | Sin evaluación LOSO | ALTO | P1 | (falta) | Implementar cross-validation por firmante | 8h |
| MLOPS-008 | MLOPS | Sin evaluación LOSO | ALTO | P1 | Ya en AI-007 | — | — |
| DOC-003 | DOC | Sin guía de usuario | MEDIO | P2 | (falta) | Crear docs/GUIA_USUARIO.md | 8h |
| DOC-005 | DOC | Sin LICENSE | BAJO | P2 | (falta) | Seleccionar y agregar licencia | 30min |
| DEP-001 | DEP | TensorFlow como dependencia obligatoria (500MB) | MEDIO | P2 | requirements.txt | Separar requirements-tensorflow.txt | 1h |
| DEP-002 | DEP | Sin versiones fijadas (requirements.lock) | ALTO | P1 | requirements.txt | pip freeze > requirements.lock | 30min |
| DEP-004 | DEP | jspdf (~200KB) sin uso confirmado | BAJO | P3 | package.json | Verificar uso; eliminar si no se usa | 30min |
| SEC-008 | SEC | Rutas del sistema en respuesta de /health | BAJO | P3 | api_server.py:668-677 | Eliminar data_dir y log_dir de response | 30min |

---

## RESUMEN POR PRIORIDAD

| Prioridad | Cantidad | Total esfuerzo estimado |
|-----------|----------|------------------------|
| P0 (Crítico — hacer HOY) | 6 | ~4.5h |
| P1 (Alto — próxima semana) | 12 | ~40h+ (datos) |
| P2 (Medio — próxima iteración) | 24 | ~145h |
| P3 (Bajo — deuda técnica) | 16 | ~55h |
| **Total** | **58 hallazgos** | **~245h+** |

---

## RESUMEN POR CATEGORÍA

| Categoría | Hallazgos |
|-----------|-----------|
| Seguridad (SEC) | 8 |
| Inteligencia Artificial (AI) | 7 |
| Código (CODE) | 8 |
| Arquitectura (ARCH) | 3 |
| Infraestructura (INFRA) | 5 |
| Base de datos (DB) | 2 |
| Pruebas (TEST) | 2 |
| MLOps (MLOPS) | 7 |
| Rendimiento (PERF) | 3 |
| Privacidad (PRIV) | 4 |
| Accesibilidad (ACC) | 3 |
| Documentación (DOC) | 5 |
| Dependencias (DEP) | 3 |
| **Total** | **60 hallazgos únicos** |

---

## HALLAZGOS QUE DETECTARÁN BUGS AL CORREGIRSE

Los siguientes hallazgos, al ser corregidos, detectarán un bug activo con un test:

| Corrección | Bug detectado | Test que lo confirma |
|------------|-------------|---------------------|
| SEC-003 | /train sin auth | test_train_should_require_auth_DETECTS_SEC003 |
| SEC-003 | /reset sin auth | test_reset_should_require_auth_DETECTS_SEC003 |
| SEC-002 | JWT default inseguro | test_jwt_default_secret_is_not_in_use |
| AI-002 | Data leakage | test_train_model_accuracy_cross_validated |
| CODE-002 | Credenciales en LoginScreen | test_login_screen_no_default_credentials |

