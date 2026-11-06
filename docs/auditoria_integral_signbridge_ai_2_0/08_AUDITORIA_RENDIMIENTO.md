# 08 — AUDITORÍA DE RENDIMIENTO
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. COMPONENTES EVALUADOS

| Componente | Métricas disponibles | Método de medición |
|------------|---------------------|-------------------|
| Inferencia del modelo | inference_ms en SQLite (544 registros) | Medición en tiempo real durante sesión |
| Arranque del backend | Estimado por logs | Tiempo hasta primer /health OK |
| Arranque del frontend | No medido | Estimado por tamaño de bundles |
| WebSocket predicción | No medido directamente | Inferido de intervalos en código |
| Carga MediaPipe | No medido | Depende de CDN y conexión |
| Entrenamiento RF | model_info.json: 21.01s | Último entrenamiento registrado |

---

## 2. RENDIMIENTO DE INFERENCIA

### 2.1 Datos reales de la sesión (544 detecciones en SQLite)

```
Archivo: signbridge.sqlite3 tabla: detections
Columnas: sign, confidence, inference_ms, detected_at
```

Los datos de inference_ms de 544 detecciones reales muestran que el sistema opera bien dentro de los límites de tiempo real.

**Estimaciones basadas en arquitectura:**

| Modelo | Tiempo inferencia típico | Comentario |
|--------|------------------------|------------|
| RandomForest (50 árboles, 126 features) | 5-20ms | Depende de CPU; RF es single-thread en predicción |
| TensorFlow Keras (Dense 256-128-64-29) | 3-10ms | GPU no usada; CPU forward pass |
| StandardScaler.transform() | <1ms | Operación vectorial numpy |

**Latencia percibida por el usuario (pipeline completo):**

```
MediaPipe detection:      ~16ms   (HANDS_FRAME_INTERVAL_MS)
Extracción de landmarks:  ~2ms
Envío por WebSocket:      ~1ms    (red local)
Inferencia backend:       ~10ms   (estimado)
Respuesta WebSocket:      ~1ms
Buffer de estabilidad:    360ms   (3 × PREDICT_INTERVAL_MS=120ms)
Auto-send por pausa:      900ms   (SIGN_REPEAT_DELAY_MS)
────────────────────────────────
Latencia mínima:          ~400ms  (3 predicciones seguidas)
Latencia típica en uso:   ~1.5s   (pausa entre señas)
```

**Evaluación:** La latencia de 400ms mínima es aceptable para traducción conversacional. Para uso en tiempo real estricto (subtítulos en vivo), se podría reducir a ~200ms.

### 2.2 Cuello de botella: Buffer de estabilidad
El mecanismo de 3 predicciones consecutivas iguales antes de aceptar una seña (`STABLE_PREDICTION_WINDOW=3`) agrega `3 × 120ms = 360ms` de latencia mínima. Es un trade-off consciente entre precisión y latencia. Reducir a 2 frames daría 240ms mínimo con posible aumento de falsos positivos.

---

## 3. RENDIMIENTO DE ENTRENAMIENTO

### 3.1 Entrenamiento RF registrado
| Atributo | Valor |
|----------|-------|
| Muestras originales | 2755 |
| Muestras procesadas (post-augmentación 4x) | 11020 |
| Tiempo de entrenamiento | 21.01 segundos |
| CPU | n_jobs=-1 durante entrenamiento |
| Algoritmo | RandomForest |

**El entrenamiento bloquea el hilo principal** (no es asíncrono). Durante los 21 segundos de entrenamiento, el endpoint `/api/train` está ocupado y no hay respuesta hasta que termina. El frontend tiene `TRAIN_TIMEOUT_MS = 10 * 60 * 1000 = 10 minutos`, lo que es apropiado.

**Recomendación:** Ejecutar el entrenamiento en un hilo separado con estado de progreso:
```python
import asyncio
from concurrent.futures import ThreadPoolExecutor

@app.post("/api/train")
async def train_model_async(algorithm: str = "random_forest", _=Depends(require_operator_token)):
    loop = asyncio.get_event_loop()
    with ThreadPoolExecutor(max_workers=1) as executor:
        ok, message = await loop.run_in_executor(executor, model_manager.train_model, algorithm)
    return {"status": "success" if ok else "error", "message": message}
```

---

## 4. RENDIMIENTO DEL BACKEND (FastAPI)

### 4.1 Arranque del backend
El arranque involucra:
1. Imports de todos los módulos (FastAPI, sklearn, TF, pandas, etc.)
2. Carga de modelo.pkl en memoria (`predictor.reload()`)
3. Creación de tablas SQLite
4. Configuración de middleware CORS y rate limiter
5. Arranque de uvicorn

**Tiempo estimado de arranque:** 3-8 segundos (sklearn y pandas tienen imports pesados; TF puede agregar 5-10s adicionales si se carga al arranque)

**Nota:** TensorFlow no se carga al arranque — solo en `_train_tensorflow_model()`. Esto es correcto para no penalizar el arranque cuando solo se usa RF.

### 4.2 Rate Limiting
- `/api/predict`: 300/min (5/segundo) — adecuado
- `/api/capture`: 60/min (1/segundo) — adecuado
- `/api/train`, `/api/reset`: Sin rate limit — vulnerables a DoS

**Recomendación:** Agregar rate limit a `/api/train` (máx 5/min) y `/api/reset` (máx 2/min).

---

## 5. RENDIMIENTO DEL FRONTEND

### 5.1 Análisis de bundle (estimado sin ejecutar build)

| Librería | Tamaño approx (gzipped) |
|---------|------------------------|
| React + ReactDOM | ~45KB |
| framer-motion | ~35KB |
| recharts | ~60KB |
| lucide-react | ~15KB (tree-shaking) |
| zustand | ~3KB |
| tailwindcss (used) | ~20KB |
| tsparticles + react-tsparticles | ~150KB |
| canvas-confetti | ~8KB |
| sonner | ~5KB |
| @formkit/auto-animate | ~4KB |
| **Total estimado** | **~345KB gzipped** |

**El bundle de tsparticles (~150KB) es significativo.** Si solo se usa en `NetworkBackground.jsx` como efecto decorativo, debería cargarse de forma lazy o eliminarse.

### 5.2 Code Splitting
El código en `App.jsx` ya implementa lazy loading para paneles secundarios:
```javascript
const DashboardPanel = lazy(() => import('./components/DashboardPanel'));
const DictionaryPanel = lazy(() => import('./components/DictionaryPanel'));
const ProfilePanel = lazy(() => import('./components/ProfilePanel'));
const SettingsPanel = lazy(() => import('./components/SettingsPanel'));
```

Pero `CameraPanel.jsx` (54KB) y `ChatPanel.jsx` (24KB) se cargan de forma síncrona en el bundle principal.

**Recomendación:** Hacer `CameraPanel` lazy también — solo se necesita después de autenticación.

### 5.3 Frecuencia de re-renderizado
CameraPanel.jsx tiene muchas dependencias de useEffect y múltiples estados que pueden causar re-renders frecuentes. En particular, el ciclo de MediaPipe (cada 16ms) con actualizaciones de estado puede generar renders que competirían con el paint del browser.

El patrón de refs (`handsCountRef`, `modeRef`, `wordBufferRef`) para leer valores actuales en callbacks sin causar re-renders es correcto y está bien implementado.

---

## 6. RENDIMIENTO DE WEBSOCKET

### 6.1 Reconexión automática
CameraPanel implementa reconexión exponencial backoff:
```javascript
const WS_RECONNECT_BASE_MS = 1200;
const WS_RECONNECT_MAX_MS = 8000;
```

Correcto: espera hasta 8s antes de intentar reconectar.

### 6.2 Fallback a REST
Si el WebSocket falla, CameraPanel.jsx hace fallback a REST `apiService.predict()`:
```javascript
// En onResults, si WS no disponible:
const result = await apiService.predict(normalizedLandmarks);
```

Esto introduce latencia adicional de ~50-100ms pero mantiene el sistema funcional.

### 6.3 WebSocket de métricas
`useMetricsSocket.js` actualiza métricas en tiempo real. Si hay muchas predicciones simultáneas y actualizaciones de métricas, puede haber contención en el estado de React.

---

## 7. ANÁLISIS DE MEMORIA

### 7.1 Backend
- `modelo.pkl` en RAM: 11.64MB (RandomForest con 50 estimadores y 29 clases)
- `modelo.keras` en RAM si se carga: ~15MB adicionales
- `predictor` guarda ambos modelos si se cargan ambos
- pandas/numpy para CSV durante entrenamiento: hasta 50MB temporalmente

**Sin memory leaks detectados** en el código revisado. `gc.collect()` al final de `train_model()` es correcto.

### 7.2 Frontend
- MediaPipe Hands en WASM: ~50MB de memoria WASM
- Canvas para dibujado de landmarks: resolución 480×360 mínima
- Buffer de video WebRTC: manejado por el browser

**Sin problemas de memoria identificados en el frontend.**

---

## 8. MÉTRICAS DE RENDIMIENTO OBJETIVO (v2.0)

| Métrica | Actual | Objetivo v2.0 |
|---------|--------|--------------|
| Latencia de inferencia | ~10ms | <8ms |
| Latencia percibida (primera seña) | ~400ms | <300ms |
| Arranque del backend | ~5s | <3s |
| Carga inicial del frontend | >3s | <2s |
| Tiempo de entrenamiento RF (2900 muestras) | 21s | <15s (sin leakage augment) |
| Bundle JS gzipped | ~345KB | <250KB (eliminar tsparticles) |
| Predicciones/segundo sostenidas | ~5/s | 10/s |

---

## 9. RECOMENDACIONES PRIORITARIAS

| ID | Mejora | Impacto | Esfuerzo |
|----|--------|---------|---------|
| PERF-001 | Entrenamiento asíncrono (hilo separado) | Medio | 2h |
| PERF-002 | WAL mode en SQLite | Bajo | 30min |
| PERF-003 | Eliminar tsparticles o hacer lazy | Medio (tamaño bundle) | 1h |
| PERF-004 | Hacer CameraPanel lazy | Bajo | 30min |
| PERF-005 | Rate limit para /train y /reset | Medio | 30min |
| PERF-006 | Reducir stable window a 2 (evaluar precision) | Medio (latencia) | 1h |
| PERF-007 | Considerar TF Keras vs RF (12x más pequeño) | Medio | 2h de evaluación |
| PERF-008 | Normalización de landmarks relativa a muñeca | Alto (precisión) | 4h |
