# 07 — AUDITORÍA DE PRUEBAS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. ESTADO ACTUAL DE PRUEBAS

**Resultado de ejecución real (2026-10-16):**
```
============================= test session starts =============================
platform win32 -- Python 3.11.9, pytest-9.0.3, pluggy-1.6.0
rootdir: C:\Users\ADRIAN\OneDrive\Desktop\Proyecto Señas\detector de señas
plugins: anyio-4.13.0
collected 7 items

tests/test_api_endpoints.py::FastAPIEndpointTests::test_ai_chat_endpoint_offline    PASSED [ 14%]
tests/test_api_endpoints.py::FastAPIEndpointTests::test_predict_endpoint_contract   PASSED [ 28%]
tests/test_api_endpoints.py::FastAPIEndpointTests::test_settings_endpoint_roundtrip PASSED [ 42%]
tests/test_api_endpoints.py::FastAPIEndpointTests::test_system_metrics_endpoint     PASSED [ 57%]
tests/test_backend_contracts.py::BackendContractTests::test_ai_router_offline_fallback_contract PASSED [ 71%]
tests/test_backend_contracts.py::BackendContractTests::test_metrics_snapshot_shape  PASSED [ 85%]
tests/test_backend_contracts.py::BackendContractTests::test_settings_are_persisted_and_sanitized PASSED [100%]

============================== 7 passed in 7.51s ==============================
```

**Todos los tests pasan. Sin embargo, la cobertura es insuficiente para el sistema completo.**

---

## 2. ANÁLISIS DE COBERTURA

### 2.1 Cobertura estimada por módulo

| Módulo | Tests existentes | Cobertura estimada | Estado |
|--------|-----------------|-------------------|--------|
| api_server.py (rutas principales) | 2 (predict, settings) | ~20% | INSUFICIENTE |
| model_manager.py | 0 | 0% | CRITICO |
| predictor.py | 0 | 0% | CRITICO |
| ai_assistant.py | 0 | 0% | BAJO |
| backend/ai/ai_router.py | 1 (offline fallback) | ~30% | BAJO |
| backend/database/sqlite_store.py | 1 (settings) | ~25% | BAJO |
| backend/services/settings_service.py | 1 (sanitización) | ~50% | MEDIO |
| backend/services/metrics_service.py | 1 (shape) | ~40% | BAJO |
| backend/ai/gemini_service.py | 0 | 0% | BAJO |
| WebSockets (/ws/predict, /ws/ai) | 0 | 0% | CRITICO |
| Autenticación (JWT) | 0 | 0% | CRITICO |
| Endpoints sin auth (reset, train) | 0 | 0% | CRITICO |
| Frontend (React) | 0 | 0% | NO IMPLEMENTADO |
| E2E | 0 | 0% | NO IMPLEMENTADO |

**Cobertura global estimada: <15%**

---

## 3. ANÁLISIS DE LAS PRUEBAS EXISTENTES

### 3.1 test_api_endpoints.py

**test_ai_chat_endpoint_offline**
- Verifica que `/api/ai/chat` devuelve respuesta cuando IA está offline
- Usa `TestClient` de FastAPI (sin servidor real)
- Bueno: verifica degradación graciosa
- Malo: no verifica autenticación requerida

**test_predict_endpoint_contract**
- Verifica que `/api/predict` con landmarks válidos devuelve el contrato correcto
- Verifica campos: `prediction`, `probability`, `inference_ms`
- Bueno: verifica contrato de respuesta
- Malo: no verifica rechazo de landmarks inválidos; no verifica autenticación

**test_settings_endpoint_roundtrip**
- Verifica que se puede guardar y leer settings
- Bueno: verifica persistencia bidireccional
- Malo: no verifica sanitización de claves no permitidas

**test_system_metrics_endpoint**
- Verifica que `/api/system/metrics` devuelve estructura correcta
- Bueno: verifica que métricas tienen los campos esperados
- Malo: no verifica rangos válidos de valores

### 3.2 test_backend_contracts.py

**test_ai_router_offline_fallback_contract**
- Verifica que AIRouter en modo offline no lanza excepción
- Verifica que la respuesta tiene campo `text`
- Bueno: prueba crítica de degradación graciosa
- Malo: no verifica contenido de la respuesta

**test_metrics_snapshot_shape**
- Verifica que MetricsService.snapshot() devuelve diccionario con campos esperados
- Bueno: prueba de contrato de estructura de datos
- Malo: sin base de datos real; no verifica tipos de valores

**test_settings_are_persisted_and_sanitized**
- Verifica whitelist de claves en SettingsService
- Bueno: único test de seguridad de whitelist
- Malo: no verifica sanitización de valores

---

## 4. GAPS CRÍTICOS DE PRUEBAS

### GAP-001: Sin pruebas de autenticación
Las siguientes verificaciones de seguridad NO tienen cobertura:

```python
# Pruebas necesarias:
def test_capture_requires_auth():
    """Sin token, /capture debe devolver 401"""
    res = client.post("/api/capture", json={"label": "TEST", "landmarks": [0.1]*126})
    assert res.status_code == 401

def test_train_should_require_auth():
    """DETECTA BUG SEC-003: /train no exige auth"""
    res = client.post("/api/train?algorithm=random_forest")
    # Actualmente: 200 OK (BUG)
    # Esperado: 401 Unauthorized
    assert res.status_code == 401

def test_reset_should_require_auth():
    """DETECTA BUG SEC-003: /reset no exige auth"""
    res = client.delete("/api/reset")
    # Actualmente: 200 OK (BUG)
    # Esperado: 401 Unauthorized
    assert res.status_code == 401

def test_invalid_token_rejected():
    """Token forjado debe ser rechazado"""
    res = client.get("/api/auth/me", headers={"Authorization": "Bearer fake.token.here"})
    assert res.status_code == 401
```

### GAP-002: Sin pruebas del ModelManager
```python
# Pruebas necesarias:
def test_save_data_rejects_invalid_landmark_count():
    mm = ModelManager(csv_file=tmp_csv)
    mm.save_data([0.1] * 10, "TEST")  # 10 != 63 ni 126
    assert not Path(tmp_csv).exists()

def test_train_model_creates_model_and_metadata():
    # Capturar datos, entrenar, verificar archivos generados

def test_restore_backup():
    # Crear backup, eliminar modelos, restaurar
```

### GAP-003: Sin pruebas de WebSocket
```python
# Pruebas necesarias (con pytest-asyncio):
async def test_predict_websocket_returns_prediction():
    async with client.websocket_connect("/api/ws/predict") as ws:
        await ws.send_json({"landmarks": [0.5] * 126})
        data = await ws.receive_json()
        assert "prediction" in data
        assert "probability" in data

async def test_ai_websocket_requires_valid_token():
    async with client.websocket_connect("/api/ws/ai?token=invalid") as ws:
        # Debe cerrar la conexión con código 1008
```

### GAP-004: Sin pruebas de predictor.py
```python
def test_predictor_loads_model():
    p = SignPredictor(MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE, TF_MODEL_FILE)
    assert p.is_ready()

def test_predictor_rejects_wrong_feature_count():
    prediction, prob = predictor.predict([0.1] * 10)
    assert prediction is None

def test_predictor_returns_none_below_threshold():
    # Landmarks de mano vacía (todos ceros)
    prediction, prob = predictor.predict([0.0] * 126)
    assert prediction is None or prob < 0.4
```

### GAP-005: Sin pruebas frontend (Vitest/React Testing Library)
No existe ninguna prueba de componentes React:
- LoginScreen: verifica render, manejo de errores de login
- CameraPanel: verifica estados de modo, buffer de palabras
- DashboardPanel: verifica carga de datos y renderizado de gráficos

### GAP-006: Sin pruebas E2E (Playwright)
No existe ninguna prueba End-to-End que verifique el flujo completo usuario → sistema.

---

## 5. SUITE DE PRUEBAS RECOMENDADA

### 5.1 Estructura propuesta

```
tests/
├── unit/
│   ├── test_predictor.py         (predictor.py — 10 tests)
│   ├── test_model_manager.py     (model_manager.py — 15 tests)
│   ├── test_auth.py              (JWT — 8 tests)
│   ├── test_sqlite_store.py      (sqlite_store.py — 10 tests)
│   ├── test_settings_service.py  (settings_service.py — 6 tests, ya 1)
│   ├── test_ai_router.py         (ai_router.py — 8 tests, ya 1)
│   └── test_ai_assistant.py      (ai_assistant.py — 5 tests)
├── integration/
│   ├── test_api_endpoints.py     (FastAPI — 20 tests, ya 4)
│   ├── test_auth_security.py     (seguridad — 10 tests)
│   └── test_websockets.py        (WS — 8 tests)
├── e2e/
│   └── test_full_workflow.py     (Playwright — 5 flujos)
└── regression/
    └── test_model_regression.py  (accuracy — 2 tests)
```

**Total estimado: 100+ tests | Cobertura objetivo: >80%**

---

## 6. PROPUESTA DE TEST INMEDIATO: DETECCIÓN DE BUGS DE SEGURIDAD

El siguiente test puede añadirse inmediatamente y detecta los bugs SEC-003 activos:

```python
# tests/test_security_audit.py
"""
Tests de seguridad que DETECTAN bugs conocidos.
Algunos deberían FALLAR con el código actual (BUG activo).
Cuando el bug se corrige, el test pasa.
"""
import pytest
from fastapi.testclient import TestClient
from api_server import app

client = TestClient(app)

def get_valid_token():
    res = client.post("/api/auth/token", data={"username": "admin", "password": "[REDACTADO: credencial expuesta]"})
    return res.json().get("access_token", "")

class TestSecurityBugs:
    
    def test_train_endpoint_requires_auth_DETECTS_SEC003(self):
        """
        BUG ACTIVO: /api/train no requiere autenticación.
        Este test FALLARÁ hasta que SEC-003 sea corregido.
        """
        res = client.post("/api/train?algorithm=random_forest")
        assert res.status_code == 401, (
            f"BUG SEC-003: /api/train devolvió {res.status_code} sin auth. "
            "Debe exigir autenticación."
        )
    
    def test_reset_endpoint_requires_auth_DETECTS_SEC003(self):
        """
        BUG ACTIVO: /api/reset no requiere autenticación.
        """
        res = client.delete("/api/reset")
        assert res.status_code == 401, (
            f"BUG SEC-003: /api/reset devolvió {res.status_code} sin auth. "
            "Debe exigir autenticación."
        )
    
    def test_jwt_default_secret_is_not_in_use(self):
        """Verifica que no se use la clave secreta pública por defecto."""
        import os
        secret = os.getenv("JWT_SECRET_KEY", "")
        assert secret and secret != "cambia-esto-en-produccion-signbridge", (
            "BUG SEC-002: JWT_SECRET_KEY no configurada o usa valor por defecto inseguro."
        )
    
    def test_forged_token_rejected(self):
        """Un token JWT forjado con clave incorrecta debe ser rechazado."""
        fake_token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZG1pbiJ9.FAKE_SIG"
        res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {fake_token}"})
        assert res.status_code == 401
    
    def test_capture_requires_valid_token(self):
        """Captura de datos debe exigir autenticación."""
        res = client.post("/api/capture", json={"label": "TEST", "landmarks": [0.1]*126})
        assert res.status_code == 401
```

---

## 7. HERRAMIENTAS RECOMENDADAS

| Tipo | Herramienta | Uso |
|------|-------------|-----|
| Unit/Integration Python | pytest + pytest-asyncio | Tests actuales |
| Cobertura Python | pytest-cov | coverage report |
| Unit React | Vitest + React Testing Library | Tests de componentes |
| E2E | Playwright | Flujos completos |
| Mutación | mutmut (Python) | Calidad de tests |
| CI | GitHub Actions | Automatización |

### Configuración mínima de CI (GitHub Actions):

```yaml
name: Tests
on: [push, pull_request]
jobs:
  test-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.11' }
      - run: pip install -r requirements.txt
      - run: python -m pytest tests/ -v --tb=short --cov=. --cov-report=term-missing
  
  test-frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '22' }
      - run: cd signbridge-web && npm ci && npm test
```

---

## 8. PRIORIDADES

| Prioridad | Acción | Tiempo estimado |
|-----------|--------|----------------|
| P0 | Crear test_security_audit.py que detecte SEC-003 | 30 min |
| P1 | Crear tests para predictor.py y model_manager.py | 4h |
| P1 | Crear tests de autenticación JWT completos | 2h |
| P2 | Agregar tests de WebSocket | 3h |
| P2 | Configurar GitHub Actions CI | 1h |
| P2 | Agregar pytest-cov y objetivo de 70% cobertura | 1h |
| P3 | Crear tests de componentes React con Vitest | 8h |
| P3 | Crear tests E2E con Playwright | 8h |

