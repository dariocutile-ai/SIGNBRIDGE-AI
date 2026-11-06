# 00 — RESUMEN EJECUTIVO
# Auditoría Técnica Integral — SignBridge AI → 2.0

**Fecha de auditoría:** 2026-10-16  
**Entorno:** Windows 11, Python 3.11.9, Node 22.x  
**Auditor técnico:** Antigravity AI (Claude Sonnet 4.6)  
**Estado del sistema durante la auditoría:** Backend en ejecución (puerto 8080), Frontend Vite en ejecución (puerto 5173)

---

## 1. ESTADO GENERAL DE SIGNBRIDGE AI

SignBridge AI es un sistema **parcialmente funcional** con una arquitectura dual (frontend React + Vite / backend FastAPI) que realiza reconocimiento de señas estáticas de una sola mano o de ambas manos mediante MediaPipe y modelos sklearn/TensorFlow locales. El sistema puede arrancar, autenticar usuarios, capturar landmarks, entrenar modelos y realizar inferencia en tiempo real.

**Calificación general por área:**

| Área | Estado | Calificación |
|------|--------|--------------|
| Arranque e integración | Funcional | BUENO |
| Backend FastAPI | Funcional con defectos | MEDIO |
| Frontend React | Funcional con deuda técnica | MEDIO |
| Pipeline de IA | Funcional, limitaciones científicas | MEDIO |
| Seguridad | Defectos críticos y altos | CRITICO |
| Pruebas | Insuficientes | ALTO |
| Documentación | Escasa | MEDIO |
| MLOps | Rudimentario | MEDIO |
| Privacidad | Sin política formal | MEDIO |
| Accesibilidad | No evaluada | DESCONOCIDO |

---

## 2. QUE FUNCIONA REALMENTE

**Implementación encontrada Y verificada funcionalmente:**

1. **Arranque completo del sistema** — start.bat inician backend y frontend. Backend confirmado en puerto 8080, frontend en 5173. Prueba: HTTP 200 en /health y /app.

2. **Autenticación JWT** — Login con usuario admin / PIN [REDACTADO: credencial expuesta] devuelve token JWT válido. Confirmado con TestClient en pruebas automáticas.

3. **Inferencia de predicción** — Modelo RandomForest (11.64 MB, 50 estimadores, 126 features, 29 clases) cargado en memoria. Endpoint /api/predict responde. Pruebas automáticas: 7/7 PASSED.

4. **Captura de muestras** — Endpoint /api/capture guarda landmarks en CSV correctamente con validación de tamaño y consistencia.

5. **Entrenamiento de modelos** — ModelManager.train_model() soporta random_forest, svm, mlp, tensorflow. Incluye backups, historial de versiones (24 versiones en models_history/) y SHA-256 de artefactos.

6. **Chat IA con fallback offline** — AIRouter intenta Gemini -> Groq -> OpenRouter -> offline. Modo offline funciona con reglas locales. Confirmado con prueba automática.

7. **WebSockets de predicción y métricas** — /api/ws/predict y /api/ws/metrics implementados y aceptan conexiones.

8. **Glosario dinámico** — /api/dictionary devuelve las clases entrenadas con conteos. Confirmado con respuesta real durante la sesión.

9. **Persistencia SQLite** — 7 tablas activas: system_metrics (13 rows), app_settings (1 row), detections (544 rows), ai_messages (15 rows).

10. **Cámara y MediaPipe** — useMediaPipeScripts.js carga los CDN de MediaPipe. CameraPanel.jsx gestiona ciclo completo: inicio, detección, predicción, captura.

---

## 3. LOS CINCO PROBLEMAS MAS GRAVES

### [SEC-001] Credenciales hardcodeadas en producción — CRITICO P0
api_server.py línea 166-168: OPERATORS = {"admin": "[REDACTADO: credencial expuesta]", "OP-9482": "pin1234"}. También en LoginScreen.jsx líneas 19-20. Cualquier persona con acceso al repositorio conoce las credenciales.

### [SEC-002] Clave JWT con valor por defecto inseguro — CRITICO P0
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "cambia-esto-en-produccion-signbridge") (api_server.py:159). Sin .env, el sistema usa una clave conocida públicamente. Un atacante puede forjar tokens válidos.

### [SEC-003] Endpoints destructivos sin autenticación — CRITICO P0
DELETE /api/reset (api_server.py:1029-1043) y POST /api/train (api_server.py:907) no exigen token de operador. Cualquiera puede destruir el dataset y los modelos o lanzar un entrenamiento que consume CPU.

### [AI-001] Riesgo de carga de Pickle no confiable — ALTO P1
predictor.py línea 96: pickle.load(f) sobre modelo.pkl. Si un archivo de modelo es reemplazado por un atacante, puede ejecutar código arbitrario al cargarlo. Sin validación de hash antes de cargar.

### [CODE-001] Código muerto tras return en funciones críticas — ALTO P1
api_server.py líneas 937-1089: código inalcanzable después de return en train_model() y correct_grammar(). Este código implementa lógica alternativa que nunca se ejecuta, incluyendo un entrenamiento paralelo con RF básico y reglas NLP alternativas. Indica refactorización incompleta.

---

## 4. ELEMENTOS QUE SOBRAN

| Elemento | Tipo | Razón |
|----------|------|-------|
| api_server.py L937-1089 | Código muerto | Después de return, nunca ejecutado |
| api_server.py L1046-1089 correct_grammar | Código muerto | Segunda implementación tras return |
| modelo.pkl.bak, scaler.pkl.bak, model_info.json.bak | Archivos de backup | Gestionados por models_history/ (24 versiones) |
| ai_assistant.py AINaturalLanguage | Código legado | Reemplazado funcionalmente por AIRouter offline |
| backend.spec, server.spec | Specs PyInstaller | No referenciados en documentación actual |
| no usar/ directorio | Archivos deprecated | Nombre indica desuso explícito |
| tmp-backend-test-data/, tmp-backend-test-logs/ | Artefactos de prueba | No limpiados automáticamente |

---

## 5. QUE NO DEBE ELIMINARSE

| Elemento | Razón |
|----------|-------|
| modelo.pkl + scaler.pkl + model_info.json | Modelo activo en producción, 98.82% accuracy |
| datos_senas.csv | Dataset principal: 2900 muestras, 29 clases, 127 columnas |
| models_history/ (24 versiones) | Historial de modelos para rollback |
| backend/ completo | Arquitectura modular ya migrada parcialmente |
| signbridge-web/src/ completo | Frontend funcional completo |
| signbridge.sqlite3 | Base de datos operacional con 544 detecciones reales |
| backend/ai/ai_router.py | Lógica de fallback IA multi-proveedor |
| backend/ai/memory_manager.py | Memoria conversacional persistida |
| modelo.keras | Alternativa TF lista para usar si se cambia el backend |

---

## 6. RIESGOS DE SEGURIDAD A CORREGIR PRIMERO

| Prioridad | ID | Descripción | Acción inmediata |
|-----------|-----|-------------|-----------------|
| P0 | SEC-001 | Credenciales hardcodeadas | Mover a variables de entorno; eliminar del código |
| P0 | SEC-002 | JWT secret inseguro por defecto | Generar clave aleatoria de 32+ bytes; no tener default |
| P0 | SEC-003 | /reset y /train sin auth | Agregar Depends(require_operator_token) |
| P1 | SEC-004 | Token en localStorage sin HttpOnly | Migrar a cookie HttpOnly o evaluar impacto en PWA |
| P1 | AI-001 | pickle.load sin validación de hash | Verificar SHA-256 antes de cargar |
| P2 | SEC-005 | WebSocket /ws/predict sin autenticación | Agregar token requerido igual que /ws/metrics |

---

## 7. PROBLEMAS QUE AFECTAN AL MODELO DE IA

| ID | Problema | Evidencia |
|----|----------|-----------|
| AI-002 | Data leakage probable: augmentación antes del split | model_manager.py L395-407: noise/scaling de X completo, luego split |
| AI-003 | Accuracy 98.82% no representativa — mismo firmante | Solo 1 firmante (Adrian), 100 muestras por clase, capturadas en sesión única |
| AI-004 | Sin rechazo de entradas desconocidas | Umbral fijo 0.4 en predictor.py:151; sin OOD detection |
| AI-005 | Solo señas estáticas — no hay reconocimiento temporal | J, Z, Ñ requieren movimiento; capturadas como frame estático |
| AI-006 | MediaPipe cargado desde CDN externo | Dependencia de Internet para arranque de cámara |
| AI-007 | No hay evaluación Leave-One-Signer-Out | Imposible medir generalización con datos actuales |

---

## 8. ESTANDARES RELEVANTES

| Estándar | Aplicabilidad | Estado |
|----------|---------------|--------|
| OWASP Top 10 | Alta — API Web | A07 (auth fallos), A08 (software integrity) incumplidos |
| OWASP API Security Top 10 | Alta | API5 (auth), API8 (security misconfiguration) afectados |
| ISO/IEC 25010 | Referencia calidad | Sin evaluación formal |
| WCAG 2.2 AA | Media — usuarios sordos | Sin evaluación formal |
| NIST AI RMF | Media — sistema IA | Sin evaluación formal |
| ISO/IEC 27001 | Baja (académico-comercial local) | Sin controles formales |

---

## 9. TABLA DE PRIORIDADES CONSOLIDADA

| ID | Hallazgo | Severidad | Prioridad | Evidencia | Acción |
|----|----------|-----------|-----------|-----------|--------|
| SEC-001 | Credenciales hardcodeadas | CRITICO | P0 | api_server.py:166-168 | Mover a .env |
| SEC-002 | JWT secret inseguro | CRITICO | P0 | api_server.py:159 | Forzar variable obligatoria |
| SEC-003 | Reset/Train sin auth | CRITICO | P0 | api_server.py:907,1029 | Agregar token dep |
| AI-001 | Pickle sin validación hash | ALTO | P1 | predictor.py:96 | Verificar SHA-256 |
| CODE-001 | Código muerto post-return | ALTO | P1 | api_server.py:937-1089 | Eliminar |
| AI-002 | Data leakage en augmentación | ALTO | P1 | model_manager.py:395-407 | Split antes de augment |
| AI-003 | Accuracy sobreestimada | ALTO | P1 | model_info.json | Datos multi-firmante |
| TEST-001 | Cobertura insuficiente | MEDIO | P2 | tests/ — 7 tests solamente | Agregar suite completa |
| SEC-004 | Token en localStorage | MEDIO | P2 | useAuthSession.js:5 | Evaluar HttpOnly cookie |
| SEC-005 | WS predict sin auth | MEDIO | P2 | api_server.py:835 | Agregar token query param |
| AI-004 | Sin rechazo OOD | MEDIO | P2 | predictor.py:151 | Implementar umbral + rechazo |
| AI-005 | Sin reconocimiento temporal | MEDIO | P3 | CameraPanel.jsx | Pipeline LSTM/temporal |
| AI-006 | MediaPipe desde CDN | MEDIO | P2 | useMediaPipeScripts.js | Bundle local |
| ARCH-001 | api_server.py monolítico | BAJO | P3 | api_server.py (1281 líneas) | Migrar a create_app() |
| DOC-001 | README desactualizado | BAJO | P3 | README.md | Actualizar |
| MLOPS-001 | Sin registro de experimentos | MEDIO | P2 | models_history/ rudimentario | MLflow ligero |

---

## 10. FORTALEZAS A CONSERVAR

1. Pipeline completo de extremo a extremo funcional — desde cámara hasta predicción mostrada al usuario.
2. Sistema de backup y versionado de modelos automático — 24 versiones históricas.
3. Arquitectura modular backend/ ya iniciada con buena separación de responsabilidades.
4. AIRouter con fallback multi-proveedor — diseño robusto y testeable.
5. SQLiteStore con threading correcto (Lock) y persistencia de detecciones.
6. SettingsService con whitelist explícita de claves permitidas — buen patrón de seguridad.
7. Dataset balanceado — 100 muestras exactas por clase, 29 clases.
8. Pruebas automáticas 7/7 PASSED — base para expandir la suite.
9. ModelManager con IsolationForest para detección de anomalías y data augmentation.
10. Limpieza de clases con pocas muestras automática durante entrenamiento.

---

*Documento generado por Antigravity AI a partir de inspección directa del código fuente, ejecución de pruebas locales y análisis de artefactos el 2026-10-16. Todos los hallazgos tienen evidencia de ubicación en archivos reales.*

