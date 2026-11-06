# 03 — AUDITORÍA DE CÓDIGO
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. RESUMEN DE CALIDAD DE CÓDIGO

| Métrica | Estado |
|---------|--------|
| Lenguaje backend | Python 3.11 (sin type hints completos) |
| Lenguaje frontend | JavaScript (JSX, sin TypeScript) |
| Linter Python ejecutado | No (ruff/flake8 no instalados en entorno) |
| Linter frontend ejecutado | ESLint disponible (eslint.config.js existe) |
| Pruebas automáticas | 7/7 PASSED |
| Archivos con código muerto | 1 crítico (api_server.py) |
| Funciones duplicadas | Múltiples en api.js y api_server.py |

---

## 2. HALLAZGOS CRÍTICOS

### CODE-001: Código muerto tras return — api_server.py
**Severidad:** ALTO | **Prioridad:** P1

**Ubicación:** `api_server.py` líneas 937–1089

**Evidencia directa:**
```python
# Línea 907-935: función train_model()
@app.post("/train")
@app.post("/api/train")
def train_model(algorithm: str = "random_forest"):
    try:
        ...
        ok, message = model_manager.train_model(algorithm=algorithm)
        ...
        return { ... }   # <-- RETURN aquí, línea ~935
    except HTTPException:
        raise
    except Exception as exc:
        raise ...

    # CÓDIGO INALCANZABLE (líneas 937-1026):
    if not DATA_FILE.exists():   # Nunca se ejecuta
        raise HTTPException(...)
    
    # Implementación alternativa de RF básico... (90 líneas muertas)
```

**Consecuencia:** Hay una segunda implementación de entrenamiento (RandomForest básico sin augmentación ni scaler) y una segunda implementación de `correct_grammar` que NUNCA se ejecutan. Puede confundir a futuros desarrolladores.

**Solución:** Eliminar líneas 937-1089 después de verificar que `model_manager.train_model()` cubre todos los casos.

---

### CODE-002: Credenciales hardcodeadas en LoginScreen.jsx
**Severidad:** CRÍTICO | **Prioridad:** P0

**Ubicación:** `signbridge-web/src/components/LoginScreen.jsx` líneas 19-20

```javascript
const [operatorId, setOperatorId] = useState('admin');
const [password, setPassword] = useState('[REDACTADO: credencial expuesta]');
```

**Consecuencia:** El formulario de login se pre-rellena con las credenciales de administrador. Cualquier persona que abra la aplicación puede hacer clic en "Iniciar sesión" sin escribir nada.

**Solución:** Eliminar los valores por defecto. Los campos deben estar vacíos.

---

### CODE-003: Implementación JWT duplicada en api_server.py
**Severidad:** MEDIO | **Prioridad:** P2

**Ubicación:** `api_server.py` líneas 228-287

Existe una implementación manual de JWT HS256 (`_create_hs256_token`, `_decode_hs256_token`) que se usa como fallback cuando la librería `python-jose` no está disponible. Mantener dos implementaciones aumenta la superficie de error.

**Evidencia:**
```python
try:
    from jose import JWTError, jwt    # librería jose
    ...
except Exception:
    jwt = None    # fallback a implementación manual

def create_access_token(...):
    if jwt is None:
        return _create_hs256_token(to_encode)   # manual
    return jwt.encode(...)                       # jose
```

**Consecuencia:** Si `python-jose` no está instalada correctamente, se usa la implementación manual que no ha sido auditada exhaustivamente.

**Solución:** Hacer `python-jose` un requisito estricto sin fallback. Si no está, el servidor debe fallar al arrancar con mensaje claro.

---

## 3. DEUDA TÉCNICA — BACKEND

### CODE-004: api_server.py con 1281 líneas y múltiples responsabilidades
**Severidad:** BAJO | **Prioridad:** P3

El archivo mezcla: configuración global, definición de modelos Pydantic, lógica de autenticación, utilidades de CSV/JSON, todas las rutas API, lógica de WebSockets y la función `__main__`. La migración a `backend/api/routes/` está incompleta — las rutas antiguas siguen en api_server.py además de estar registradas en v2_router.

**Recomendación:** Completar la migración creando una función `create_app()` que `api_server.py` llame como wrapper.

---

### CODE-005: Rutas duplicadas en api_server.py
**Severidad:** BAJO | **Prioridad:** P3

Múltiples rutas registradas dos o tres veces:
```python
@app.post("/predict")
@app.post("/api/predict")     # Ambas hacen lo mismo

@app.get("/stats/session")
@app.get("/api/stats/session")  # Idem

@app.get("/")
@app.get("/health")
@app.get("/api/health")       # Triple
```

Además, las rutas v2 repiten la funcionalidad: `/api/v2/prediction/predict` vs `/api/predict`.

---

### CODE-006: Uso de datetime.utcnow() deprecated
**Severidad:** BAJO | **Prioridad:** P3

**Ubicación:** `api_server.py` línea 258, 265

```python
if exp is not None and datetime.utcnow().timestamp() > float(exp):
expire = datetime.utcnow() + (expires_delta or ...)
```

`datetime.utcnow()` está deprecated en Python 3.12+. Debe reemplazarse con `datetime.now(timezone.utc)`.

---

### CODE-007: Variables globales mutables en api_server.py
**Severidad:** BAJO | **Prioridad:** P3

Objetos globales como `predictor`, `model_manager`, `sqlite_store` se crean al inicio del módulo. En un entorno multi-worker (múltiples procesos uvicorn), cada proceso tiene su propia copia sin sincronización. El sistema actual usa un solo worker, por lo que no es problema inmediato, pero limita la escalabilidad.

---

## 4. DEUDA TÉCNICA — FRONTEND

### CODE-008: CameraPanel.jsx con 1080 líneas y múltiples responsabilidades
**Severidad:** MEDIO | **Prioridad:** P2

Este componente maneja: estado de cámara, MediaPipe hands, inferencia WebSocket, captura de datos, modo academia gamificado, buffer de palabras, HUD técnico, subtítulos, efectos de partículas, confeti, canvas rendering, ciclo de vida de WebSocket con reconexión. Debería dividirse en al menos 5 componentes/hooks.

**Hooks candidatos a extraer:**
- `usePredictionWebSocket()` — WS + reconexión
- `useMediaPipeHands()` — inicialización y ciclo de vida
- `useSignBuffer()` — buffer de palabras y auto-envío
- `useAcademyMode()` — gamificación

---

### CODE-009: App.jsx con 544 líneas y más de 25 useState
**Severidad:** MEDIO | **Prioridad:** P2

App.jsx gestiona: autenticación, routing, estado de cámara, modo kiosco, modo focus, idioma, contraste, métricas de sesión, drawer de chat, estadísticas, telemetría y mucho más. Hay más de 25 variables de estado local.

---

### CODE-010: Funciones duplicadas en api.js
**Severidad:** BAJO | **Prioridad:** P3

```javascript
predict: async (landmarks) => {...},
predictSign: async (landmarks) => apiService.predict(landmarks),  // alias

capture: async (label, landmarks) => {...},
captureSign: async (label, landmarks) => apiService.capture(...),  // alias

train: async (algorithm) => {...},
trainModel: async (algorithm) => apiService.train(algorithm),  // alias
```

Tres funciones duplicadas como alias sin documentación. Debería existir solo una implementación.

---

### CODE-011: Routing manual sin React Router
**Severidad:** BAJO | **Prioridad:** P3

**Ubicación:** `App.jsx` línea 34

```javascript
const [routePath, setRoutePath] = useState(() => window.location.pathname);
```

El routing se implementa manualmente con useState y popstate. Los paneles Dashboard, Dictionary, Settings, Profile se muestran como modales encima de la pantalla principal, no como rutas reales. Esto dificulta el bookmarking, el historial del navegador y la accesibilidad.

---

### CODE-012: Estado mutable en refs con duplicación en state
**Severidad:** BAJO | **Prioridad:** P3

En CameraPanel.jsx hay un patrón repetido de duplicar estado en refs para acceso en callbacks:
```javascript
const [captureLabel, setCaptureLabel] = useState('');
const captureLabelRef = useRef('');
useEffect(() => { captureLabelRef.current = captureLabel; }, [captureLabel]);
```

Este patrón se repite para `mode`, `captureLabel`, `wordBuffer`, `academyTarget`, `comboStreak`, etc. Es correcto para casos donde se necesita el valor actual en callbacks asincrónicos, pero podría simplificarse con `useReducer` o extrayendo hooks.

---

## 5. ANÁLISIS DE IMPORTS Y DEPENDENCIAS

### Backend — Dependencias no declaradas en requirements.txt
Evidencia: `requirements.txt` no declara `psutil`, pero `metrics_service.py` lo importa.

```
requirements.txt declara: psutil>=5.9.0  ← OK, sí está declarado
```

Verificación correcta: `psutil` SÍ está en requirements.txt. Sin dependencias faltantes detectadas.

### Frontend — Dependencias en package.json
Revisión de dependencias declaradas vs usadas:

| Paquete | Declarado | Usado | Notas |
|---------|-----------|-------|-------|
| react, react-dom | Sí | Sí | OK |
| framer-motion | Sí | Sí | CameraPanel, App, LoginScreen |
| lucide-react | Sí | Sí | Iconos en todos los componentes |
| tailwindcss | Sí | Sí | Clases en todos los componentes |
| recharts | Sí | Sí | DashboardPanel |
| zustand | Sí | Sí | appStore, chatStore |
| sonner | Sí | Sí | Toasts en CameraPanel |
| @formkit/auto-animate | Sí | Sí | CameraPanel buffer animation |
| canvas-confetti | Sí | Sí | CameraPanel academy |
| react-tsparticles | Sí | NetworkBackground.jsx | Verificar si se usa en producción |
| tsparticles | Sí | Con react-tsparticles | Verificar uso activo |
| jspdf, jspdf-autotable | Sí | Pendiente verificar | Posible en DashboardPanel |

**Nota:** `react-tsparticles` y `tsparticles` son librerías pesadas (~200KB). Si solo se usan en NetworkBackground.jsx que puede no ser crítico, evaluar eliminación.

---

## 6. MANEJO DE ERRORES

### Backend
- **Bien:** HTTPException con códigos correctos (401, 422, 500) en la mayoría de rutas.
- **Bien:** Bloques try/except en todas las operaciones de I/O.
- **Mal:** `except Exception: return {}` en varios helpers silencia errores sin logging.
- **Mal:** `decode_operator_token()` retorna None en todos los errores sin distinguir "expirado" de "inválido" — impide mensajes de error informativos.

### Frontend
- **Bien:** `parseJson()` en api.js captura errores HTTP y extrae mensajes de error.
- **Bien:** `fetchWithTimeout` con AbortController en todas las peticiones.
- **Mal:** Varios `catch(() => {})` vacíos en hooks (ej: getDictionaryLabels en CameraPanel).
- **Mal:** Algunos errores de WebSocket se manejan solo con `console.error`.

---

## 7. EVALUACIÓN GLOBAL DE CALIDAD

| Dimensión | Puntuación (1-5) | Nota |
|-----------|-----------------|------|
| Legibilidad | 3/5 | Código claro en módulos pequeños; api_server.py y CameraPanel demasiado grandes |
| Consistencia | 3/5 | Módulos backend/ bien organizados; raíz mezcla estilos |
| Mantenibilidad | 3/5 | Módulos `backend/` son mantenibles; monolitos no |
| Testabilidad | 2/5 | Solo 7 tests; funciones críticas sin pruebas |
| Seguridad del código | 2/5 | Credenciales hardcodeadas, endpoints sin auth |
| Deuda técnica | Alta | Estimada en 40-60 horas para limpiar |

---

## 8. PRIORIDADES DE CORRECCIÓN DE CÓDIGO

| ID | Problema | Esfuerzo | Impacto | Prioridad |
|----|----------|---------|---------|-----------|
| CODE-002 | Credenciales en LoginScreen | Bajo (10 min) | Crítico | P0 |
| CODE-001 | Código muerto L937-1089 | Bajo (30 min) | Alto | P1 |
| CODE-006 | datetime.utcnow() deprecated | Bajo (15 min) | Bajo | P3 |
| CODE-003 | JWT doble implementación | Medio (2h) | Medio | P2 |
| CODE-005 | Rutas duplicadas | Medio (3h) | Bajo | P3 |
| CODE-008 | CameraPanel refactor | Alto (20h) | Medio | P2 |
| CODE-009 | App.jsx simplificar | Alto (15h) | Medio | P2 |
| CODE-011 | Migrar a React Router | Medio (8h) | Bajo | P3 |
| CODE-010 | Aliases en api.js | Bajo (1h) | Bajo | P3 |

