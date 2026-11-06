# 19 — ANÁLISIS DE CALIDAD BACKEND
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. RESUMEN DEL BACKEND

| Aspecto | Estado |
|---------|--------|
| Framework | FastAPI 0.100+ |
| Python | 3.11.9 |
| Servidor | uvicorn |
| Auth | JWT HS256 (python-jose + fallback manual) |
| Validación | Pydantic v2 |
| Tests | 7/7 PASSED |
| Linting | No configurado |
| Type hints | Parciales |
| Async | Parcial (mayormente sync con algunos async endpoints) |

---

## 2. ANÁLISIS MODULAR DEL BACKEND

### 2.1 backend/ai/ — MEJOR MÓDULO (Puntuación: 8/10)

**Fortalezas:**
- `AIRouter` bien diseñado con patrón de estrategia (Strategy pattern)
- Caché TTL con max items correctamente implementado en `AICache`
- Fallback gracioso a modo offline confirmado por tests
- Manejo de errores por proveedor sin propagación al siguiente
- `MemoryManager` con persistencia en SQLite

**Debilidades menores:**
- `GeminiService` concatena mensajes en texto plano en lugar de usar la API multi-turn de Gemini
- Sin tests de `GroqService` y `OpenRouterService`

### 2.2 backend/database/ — BIEN (Puntuación: 7/10)

**Fortalezas:**
- Uso correcto de `threading.Lock()` para escrituras
- Métodos atómicos (cada operación abre/cierra su conexión)
- Tablas bien separadas por dominio

**Debilidades:**
- Sin WAL mode (bloqueos en lecturas durante escrituras)
- Apertura de nueva conexión por cada operación (ineficiente a alta frecuencia)
- Sin índices en tabla `detections` para consultas por tiempo

### 2.3 backend/services/ — BUENO (Puntuación: 7.5/10)

**Fortalezas:**
- `SettingsService` con whitelist explícita de claves — buen patrón de seguridad
- `MetricsService` con `psutil` para métricas reales del sistema
- `AIService` como fachada que encapsula AIRouter y SignContextManager

**Debilidades:**
- Sin validación de tipos en SettingsService
- `MetricsService.snapshot()` puede lanzar excepciones silenciosas si psutil falla

### 2.4 backend/api/routes/ — MODERADO (Puntuación: 6/10)

**Fortalezas:**
- Rutas organizadas por dominio (auth, ai, prediction, training, etc.)
- Dependencias FastAPI usadas correctamente en algunos endpoints

**Debilidades:**
- `auth_routes.py`: el endpoint `/auth/me` no valida el token (no usa `Depends(require_operator_token)`)
- Las rutas en `v2_router` duplican las de `api_server.py`
- Sin rate limiting en rutas de training y reset del v2_router

### 2.5 api_server.py — PROBLEMÁTICO (Puntuación: 4/10)

El archivo de 1281 líneas mezcla:
- Importaciones y configuración global
- Definición de modelos Pydantic
- Lógica de autenticación
- 20+ rutas REST con lógica de negocio embebida
- Gestión de WebSockets
- Funciones de utilidad (hash de archivos, acceso al CSV)
- Código muerto inalcanzable (937-1089)

---

## 3. ANÁLISIS DE ENDPOINTS

### 3.1 Clasificación de endpoints por calidad

| Endpoint | Autenticación | Validación | Manejo errores | Calidad |
|----------|--------------|-----------|----------------|---------|
| POST /api/auth/token | No (público) | Form data | Bueno | BUENO |
| GET /api/auth/me | Token requerido | No | Básico | MEDIO |
| POST /api/predict | Token + rate limit | Pydantic + manual | Bueno | BUENO |
| POST /api/capture | Token + rate limit | Pydantic + validación tamaño | Bueno | BUENO |
| POST /api/train | **SIN AUTH** | Básica | Bueno | CRITICO |
| DELETE /api/reset | **SIN AUTH** | Básica | Bueno | CRITICO |
| POST /api/ai/chat | Token | Pydantic | Bueno | BUENO |
| GET /api/settings | Token | N/A | Bueno | BUENO |
| PUT /api/settings | Token | Whitelist | Bueno | BUENO |
| GET /api/system/metrics | Token | N/A | Bueno | BUENO |
| WS /api/ws/predict | **SIN AUTH** | Manual en mensaje | Medio | MEDIO |
| WS /api/ws/ai | Token query param | Manual | Bueno | BUENO |
| WS /api/ws/metrics | Token query param | N/A | Bueno | BUENO |

### 3.2 Análisis de tipos de retorno

Los modelos Pydantic de respuesta están bien definidos para los endpoints principales:
```python
class PredictionResponse(BaseModel):
    prediction: Optional[str]
    probability: float
    inference_ms: float

class ModelStatusResponse(BaseModel):
    ready: bool
    model_type: str
    classes_count: int
    # ...
```

**Problema:** Varios endpoints devuelven `dict` directo sin modelo Pydantic, lo que hace los contratos implícitos en lugar de explícitos.

---

## 4. ANÁLISIS DE MIDDLEWARES Y CONFIGURACIÓN

### 4.1 CORS
```python
allow_origins=[
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "tauri://localhost",
    "https://tauri.localhost",
]
```
Correctamente restrictivo para el entorno de desarrollo. Para producción, debería ser configurable via variable de entorno.

### 4.2 Rate Limiting
```python
@limiter.limit("300/minute")
async def predict_realtime(request: Request, ...):
```

Solo aplicado a `/predict` y `/capture`. Rutas de training y sistema sin límite.

### 4.3 Logging de requests
FastAPI registra requests básicos via uvicorn. El sistema tiene logging adicional personalizado via `logging_config.py`. Sin embargo, no hay logging de:
- Intentos de autenticación fallidos
- Peticiones a rutas sin autenticación (oportunidad de detección de ataques)
- Cambios en configuración del sistema

---

## 5. ANÁLISIS ASYNC vs SYNC

El backend mezcla endpoints sync y async sin criterio claro:

```python
# Sync (bloquea el event loop en operaciones lentas):
def predict_sign(request: Request, data: PredictionData, ...):
    result = predictor.predict(data.landmarks)  # CPU-bound

# Async (correcto para I/O):
async def websocket_predict(websocket: WebSocket):
    ...
```

**Problema:** `train_model()` es síncrona y bloquea uvicorn durante ~21 segundos. Con un solo worker, esto significa que NO se puede atender ninguna otra petición durante el entrenamiento.

**Solución:** Mover operaciones CPU-bound (predicción, entrenamiento) a ThreadPoolExecutor:
```python
import asyncio
from concurrent.futures import ThreadPoolExecutor

executor = ThreadPoolExecutor(max_workers=2)

@app.post("/api/predict")
async def predict_sign(data: PredictionData, _=Depends(require_operator_token)):
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(executor, predictor.predict, data.landmarks)
    return result
```

---

## 6. MANEJO DE ERRORES

### 6.1 Patrones correctos encontrados

```python
# Distinción entre HTTPException (ya formateada) y Exception genérica:
try:
    ...
except HTTPException:
    raise  # Re-raise sin modificar
except Exception as exc:
    raise HTTPException(status_code=500, detail=str(exc))
```

### 6.2 Problemas encontrados

**Silenciamiento de errores:**
```python
# En model_manager.py:
try:
    ...
except Exception as e:
    logger.error(f"Error: {e}")
    return False, str(e)  # Devuelve False sin propagar
```

El llamador en `api_server.py` verifica el retorno, lo que es correcto. Sin embargo, algunos errores deberían ser fatales (ej: el modelo no se puede cargar).

**Mensajes de error excesivamente informativos:**
```python
except Exception as exc:
    raise HTTPException(status_code=500, detail=str(exc))
```

`str(exc)` puede exponer rutas del sistema, nombres de módulos internos u otra información sensible en la respuesta de error. En producción, debería usar un mensaje genérico con el detalle solo en logs.

---

## 7. ANÁLISIS DE TYPE HINTS

El backend tiene type hints parciales:

**Bien anotado:**
```python
def predict(self, landmarks: list[float]) -> tuple[Optional[str], float]:
```

**Sin anotación:**
```python
def _get_connection(self):  # Sin tipo de retorno
    return sqlite3.connect(...)

def train_model(algorithm="random_forest"):  # Sin tipos
```

**Recomendación:** Agregar `mypy` o `pyright` en modo básico para detectar errores de tipos:
```bash
pip install mypy
mypy backend/ --ignore-missing-imports --follow-imports=silent
```

---

## 8. CALIDAD ESTIMADA POR MÓDULO

| Módulo | Puntuación | Notas |
|--------|-----------|-------|
| backend/ai/ | 8/10 | Bien diseñado, testeable |
| backend/database/ | 7/10 | Funcional, optimizable |
| backend/services/ | 7.5/10 | Buenas abstracciones |
| backend/config/ | 8/10 | Settings centralizado y claro |
| backend/utils/ | 8/10 | Logging bien configurado |
| backend/api/routes/ | 6/10 | Bien organizado, algunos bugs |
| model_manager.py | 6/10 | Funcional pero con data leakage |
| predictor.py | 6/10 | Funcional pero sin verificación de integridad |
| api_server.py | 4/10 | Monolítico, código muerto, bugs de seguridad |
| ai_assistant.py | 5/10 | Funcional pero legado |
| **Promedio global** | **6.5/10** | |

---

## 9. RECOMENDACIONES PRIORITARIAS DE BACKEND

| ID | Recomendación | Impacto | Esfuerzo |
|----|---------------|---------|---------|
| BE-001 | Agregar auth a /train, /reset, /ws/predict | CRITICO | 2h |
| BE-002 | Eliminar código muerto L937-1089 | ALTO | 30min |
| BE-003 | Hacer predicción asíncrona con ThreadPoolExecutor | MEDIO | 3h |
| BE-004 | Hacer entrenamiento asíncrono con ThreadPoolExecutor | MEDIO | 2h |
| BE-005 | Agregar ruff/flake8 para linting | BAJO | 1h |
| BE-006 | Completar type hints en módulos críticos | BAJO | 4h |
| BE-007 | Centralizar manejo de errores (mensajes seguros) | BAJO | 2h |
| BE-008 | Agregar rate limit a /train y /reset | MEDIO | 30min |
| BE-009 | Completar migración de rutas a backend/api/routes/ | BAJO | 8h |
| BE-010 | Logging de intentos de auth fallidos | MEDIO | 1h |
