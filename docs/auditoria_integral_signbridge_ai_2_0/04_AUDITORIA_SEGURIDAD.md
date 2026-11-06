# 04 — AUDITORÍA DE SEGURIDAD
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. RESUMEN DE HALLAZGOS DE SEGURIDAD

| Severidad | Cantidad | IDs |
|-----------|----------|-----|
| CRÍTICO (P0) | 3 | SEC-001, SEC-002, SEC-003 |
| ALTO (P1) | 2 | AI-001, ARCH-005 |
| MEDIO (P2) | 4 | SEC-004, SEC-005, SEC-006, SEC-007 |
| BAJO (P3) | 3 | SEC-008, SEC-009, SEC-010 |
| **Total** | **12** | |

---

## 2. HALLAZGOS CRÍTICOS (P0)

### SEC-001: Credenciales hardcodeadas en múltiples archivos
**Severidad:** CRÍTICO | **CVSS estimado:** 9.8 (AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H)  
**Estándar afectado:** OWASP A07 - Identification and Authentication Failures, OWASP API Security API5

**Evidencia — api_server.py líneas 166-172:**
```python
OPERATORS = {
    "admin": "[REDACTADO: credencial expuesta]",
    "OP-9482": "pin1234",
}
OPERATOR_HASHES = {
    username: pwd_context.hash(password) if pwd_context else password
    for username, password in OPERATORS.items()
}
```

**Evidencia — LoginScreen.jsx líneas 19-20:**
```javascript
const [operatorId, setOperatorId] = useState('admin');
const [password, setPassword] = useState('[REDACTADO: credencial expuesta]');
```

**Evidencia — README.md:**
```
Usuario: admin
Contraseña: [REDACTADO: credencial expuesta]
```

**Impacto:** Las credenciales están expuestas en 3 archivos del repositorio. Cualquier persona con acceso al código (colaboradores, fork público, lectura de archivos) puede autenticarse sin necesidad de fuerza bruta. Además, el formulario de login se pre-rellena automáticamente con las credenciales de admin.

**Solución requerida:**
```
1. Mover OPERATORS a variables de entorno:
   SIGNBRIDGE_OPERATORS=admin:hash1,OP-9482:hash2
   O preferiblemente cargar desde un archivo de usuarios cifrado.
2. Generar hashes bcrypt offline y almacenarlos en .env
3. Eliminar valores por defecto en LoginScreen.jsx
4. Actualizar README.md para no mostrar credenciales
```

---

### SEC-002: Clave secreta JWT con valor por defecto público
**Severidad:** CRÍTICO | **CVSS estimado:** 9.1 (AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N)  
**Estándar afectado:** OWASP A02 - Cryptographic Failures, OWASP API Security API8

**Evidencia — api_server.py línea 159:**
```python
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "cambia-esto-en-produccion-signbridge")
```

**Evidencia — docker-compose.yml:**
```yaml
environment:
  - JWT_SECRET_KEY=cambia-esto-en-produccion-signbridge
```

**Impacto:** Si `JWT_SECRET_KEY` no está configurada (el caso más probable en instalaciones nuevas o en Docker sin configuración adicional), el sistema usa la clave `"cambia-esto-en-produccion-signbridge"` que está pública en el repositorio. Un atacante puede forjar tokens JWT válidos para cualquier usuario:

```python
# Ataque: forjar token de admin sin conocer contraseña
import hmac, hashlib, base64, json

secret = "cambia-esto-en-produccion-signbridge"
header = base64.urlsafe_b64encode(b'{"alg":"HS256","typ":"JWT"}').rstrip(b'=')
payload = base64.urlsafe_b64encode(json.dumps({"sub":"admin","exp":9999999999}).encode()).rstrip(b'=')
sig = hmac.new(secret.encode(), f"{header.decode()}.{payload.decode()}".encode(), hashlib.sha256).digest()
token = f"{header.decode()}.{payload.decode()}.{base64.urlsafe_b64encode(sig).rstrip(b'=').decode()}"
# Con este token, acceso total como admin
```

**Solución requerida:**
```
1. Eliminar el valor por defecto: SECRET_KEY = os.getenv("JWT_SECRET_KEY")
2. Validar que la variable existe al arranque:
   if not SECRET_KEY:
       raise RuntimeError("JWT_SECRET_KEY is required")
3. Generar clave segura: python -c "import secrets; print(secrets.token_hex(32))"
4. Corregir docker-compose.yml para no incluir un valor de ejemplo
```

---

### SEC-003: Endpoints destructivos y de entrenamiento sin autenticación
**Severidad:** CRÍTICO | **CVSS estimado:** 8.6 (AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:H/A:H)  
**Estándar afectado:** OWASP API Security API1 - Broken Object Level Authorization

**Evidencia — api_server.py líneas 907-908 y 1029-1030:**
```python
@app.post("/train")
@app.post("/api/train")
def train_model(algorithm: str = "random_forest"):
    # SIN Depends(require_operator_token)
    ...

@app.delete("/reset")
@app.delete("/api/reset")
def reset_data():
    # SIN Depends(require_operator_token)
    ...
```

**Comparación con endpoint protegido correctamente (capture):**
```python
@app.post("/capture")
def capture_sign(request: Request, data: CaptureData, _: str = Depends(require_operator_token)):
```

**Impacto:**
- `DELETE /api/reset` sin auth: **Cualquier petición HTTP puede borrar el modelo, dataset y todos los datos**
- `POST /api/train` sin auth: Cualquiera puede lanzar entrenamientos que consumen 100% CPU

**Solución requerida:**
```python
@app.post("/api/train")
def train_model(algorithm: str = "random_forest", _: str = Depends(require_operator_token)):
    ...

@app.delete("/api/reset")
def reset_data(_: str = Depends(require_operator_token)):
    ...
```

---

## 3. HALLAZGOS ALTOS (P1)

### AI-001: Deserialización insegura de Pickle
**Severidad:** ALTO | **CVSS estimado:** 8.1 (AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H)  
**Estándar afectado:** OWASP A08 - Software and Data Integrity Failures

**Evidencia — predictor.py:**
```python
with open(self.model_file, "rb") as f:
    self.model = pickle.load(f)  # VULNERABLE si el archivo fue reemplazado
```

**Nota: SHA-256 calculado pero NO verificado antes de cargar:**
```python
# model_info.json tiene:
# "seguridad_firmas": { "modelo_sha256": "..." }
# Pero predictor.py no lee ni verifica este hash antes de cargar
```

**Solución requerida:**
```python
def _verify_model_integrity(self, model_file: Path) -> None:
    info_file = model_file.parent / "model_info.json"
    if not info_file.exists():
        logger.warning("model_info.json not found, skipping integrity check")
        return
    with open(info_file) as f:
        info = json.load(f)
    expected = info.get("seguridad_firmas", {}).get("modelo_sha256")
    if expected:
        actual = self._hash_file(model_file)
        if actual != expected:
            raise SecurityError(f"Model file integrity check failed. Expected {expected}, got {actual}")

# Llamar ANTES de pickle.load()
```

**Alternativa recomendada a largo plazo:** Migrar a ONNX Runtime (formato binario seguro, sin deserialización de objetos Python arbitrarios).

---

### ARCH-005: Dockerfile sin copia del directorio backend/
**Severidad:** ALTO | **Prioridad:** P1

**Evidencia — Dockerfile.api:**
```dockerfile
COPY api_server.py ./
COPY ai_assistant.py ./
COPY model_manager.py ./
COPY predictor.py ./
# FALTA: COPY backend/ ./backend/
```

**Impacto:** El contenedor Docker falla al arrancar con ImportError en la primera línea que importa `from backend.ai.ai_cache import AICache`. El despliegue en contenedores está completamente roto.

---

## 4. HALLAZGOS MEDIOS (P2)

### SEC-004: Token JWT almacenado en localStorage (XSS vulnerable)
**Evidencia — useAuthSession.js línea 5:**
```javascript
const [isAuthenticated, setIsAuthenticated] = useState(
  () => Boolean(localStorage.getItem('signbridge_token'))
);
```

**Riesgo:** localStorage es accesible por cualquier script JavaScript en la página. Un ataque XSS podría robar el token. Para aplicaciones con usuarios sensibles (salud, comunicación de personas con discapacidad), esto es un riesgo relevante.

**Mitigación recomendada:** Usar cookies con atributos `HttpOnly; Secure; SameSite=Strict`. Nota: en el contexto Tauri desktop, esto es menos crítico.

---

### SEC-005: WebSocket de predicción sin autenticación
**Evidencia — api_server.py línea 835:**
```python
@app.websocket("/ws/predict")
@app.websocket("/api/ws/predict")
async def websocket_predict(websocket: WebSocket):
    await websocket.accept()  # Sin verificación de token
```

**Comparación con WS autenticado:**
```python
@app.websocket("/api/ws/ai")
async def websocket_ai(websocket: WebSocket, token: str = Query(default="")):
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008)
        return
```

**Impacto:** Cualquiera con acceso al puerto 8080 puede usar el WebSocket para realizar inferencias sin límite y sin registro de operador.

---

### SEC-006: Rate limiting no garantizado
**Evidencia — api_server.py líneas 175-187:**
```python
if Limiter:
    limiter = Limiter(key_func=get_remote_address)
else:
    class _NoopLimiter:
        def limit(self, *_args, **_kwargs):
            def decorator(func):
                return func
            return decorator
    limiter = _NoopLimiter()
```

Si `slowapi` no está instalada, el rate limiting se convierte en un noop silencioso. El endpoint `/api/predict` quedaría sin límite de peticiones.

---

### SEC-007: Modo de operación sin verificación de integridad de settings
**Evidencia — backend/services/settings_service.py línea 43:**
```python
sanitized = {key: value for key, value in updates.items() if key in allowed}
```

La validación de whitelist de claves es correcta, pero no hay validación de tipos de valores. Un atacante autenticado podría enviar:
```json
{"confidence_threshold": "'; DROP TABLE detections; --", "predict_interval": -1}
```

Los valores incorrectos llegarían a SQLite. La base de datos usa placeholders correctamente (protegido de SQL injection), pero valores negativos o string podrían causar comportamiento inesperado en el frontend.

---

## 5. HALLAZGOS BAJOS (P3)

### SEC-008: Información sensible en respuesta de health check
**Evidencia — api_server.py líneas 668-677:**
```python
def read_root():
    return {
        "status": "Online",
        "data_dir": str(BASE_DIR),   # Ruta del sistema de archivos
        "log_dir": str(LOG_DIR),      # Ruta del sistema de archivos
    }
```

Devuelve rutas del sistema de archivos en endpoint público (sin auth). Menor riesgo, pero aumenta superficie de información para reconocimiento.

---

### SEC-009: Uso de logging de credenciales posible
Si se activa debug logging, los payloads de request podrían incluir credenciales. FastAPI no loggea cuerpos por defecto, pero conviene confirmar que el nivel INFO no exponga datos sensibles.

---

### SEC-010: Sin Content Security Policy (CSP)
El backend no configura cabeceras de seguridad HTTP como CSP, HSTS, X-Frame-Options. En un despliegue web público, estas cabeceras son necesarias.

---

## 6. MATRIZ DE RIESGO OWASP

| OWASP Top 10 2021 | Estado SignBridge | Hallazgos |
|-------------------|------------------|-----------|
| A01 - Broken Access Control | VULNERABLE | SEC-003 (sin auth en reset/train) |
| A02 - Cryptographic Failures | VULNERABLE | SEC-002 (JWT key pública) |
| A03 - Injection | PARCIALMENTE PROTEGIDO | SQLite con placeholders; sin validación tipo en settings |
| A04 - Insecure Design | MODERADO | Sin modelo de amenazas formal |
| A05 - Security Misconfiguration | VULNERABLE | Docker sin backend/, CORS permisivo |
| A06 - Vulnerable Components | DESCONOCIDO | Sin SBOM ni análisis de CVE en deps |
| A07 - Auth Failures | VULNERABLE | SEC-001 (credenciales hardcodeadas) |
| A08 - Software Integrity | VULNERABLE | AI-001 (pickle sin verificar hash) |
| A09 - Logging Failures | PARCIAL | Logging implementado; sin alertas |
| A10 - SSRF | NO APLICA | No hay fetch a URLs externas controladas por usuario |

---

## 7. PLAN DE REMEDIACIÓN INMEDIATA

**Tiempo estimado para remediación crítica: 4-6 horas**

```
Día 1 (2h):
  1. [30 min] Eliminar credenciales hardcodeadas de LoginScreen.jsx y api_server.py
             Mover a .env (crear script de generación de hash bcrypt)
  2. [30 min] Eliminar default de JWT_SECRET_KEY
             Agregar validación al arranque: if not SECRET_KEY: raise RuntimeError(...)
  3. [30 min] Agregar Depends(require_operator_token) a /train y /reset
  4. [30 min] Corregir Dockerfile.api para incluir COPY backend/ ./backend/

Día 2 (2h):
  5. [1h]  Implementar verificación de hash SHA-256 antes de pickle.load en predictor.py
  6. [30 min] Agregar autenticación al WS /ws/predict
  7. [30 min] Agregar validación de tipos en SettingsService
```

---

## 8. MODELO DE AMENAZA (STRIDE)

| Amenaza | Descripción | Mitigación actual | Estado |
|---------|-------------|------------------|--------|
| Spoofing | Forjar identidad con token JWT | JWT HS256 | VULNERABLE (clave pública) |
| Tampering | Modificar modelo.pkl | SHA-256 calculado | PARCIAL (no verificado en carga) |
| Repudiation | Negar acciones de usuario | Logs de detecciones en SQLite | PARCIAL |
| Info Disclosure | Exponer datos del sistema | Health check devuelve rutas | MENOR |
| Denial of Service | Saturar endpoint /train | Sin auth = DoS fácil | VULNERABLE |
| Elevation of Privilege | Acceso sin credenciales | Sin auth en /reset y /train | VULNERABLE |

