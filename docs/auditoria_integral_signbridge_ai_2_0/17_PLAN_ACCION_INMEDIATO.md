# 17 — PLAN DE ACCIÓN INMEDIATO (PRIMERAS 48 HORAS)
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## OBJETIVO

Este documento es una lista de verificación de las acciones que DEBEN completarse en las próximas 48 horas para eliminar todos los riesgos críticos de seguridad identificados en la auditoría.

---

## DÍA 1: CORRECCIONES DE SEGURIDAD URGENTES

### Tarea 1.1: Eliminar credenciales hardcodeadas — LoginScreen.jsx
**Tiempo:** 10 minutos  
**Riesgo eliminado:** SEC-001 (CRÍTICO)

```javascript
// ANTES (LoginScreen.jsx líneas 19-20):
const [operatorId, setOperatorId] = useState('admin');
const [password, setPassword] = useState('[REDACTADO: credencial expuesta]');

// DESPUÉS:
const [operatorId, setOperatorId] = useState('');
const [password, setPassword] = useState('');
```

### Tarea 1.2: Configurar credenciales seguras en el backend
**Tiempo:** 1-2 horas  
**Riesgo eliminado:** SEC-001 (CRÍTICO)

**Paso 1:** Generar hashes bcrypt para las contraseñas:
```python
# Ejecutar en Python:
from passlib.context import CryptContext
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
print("admin:", pwd_context.hash("NUEVA_PASSWORD_ADMIN"))
print("OP-9482:", pwd_context.hash("NUEVA_PASSWORD_OP"))
```

**Paso 2:** Agregar al archivo .env:
```
SIGNBRIDGE_ADMIN_HASH=$2b$12$...hash_generado_para_admin...
[REDACTADO: credencial expuesta]_HASH=$2b$12$...hash_generado_para_op...
```

**Paso 3:** Modificar api_server.py:
```python
# ANTES (api_server.py:166-173):
OPERATORS = {
    "admin": "[REDACTADO: credencial expuesta]",
    "OP-9482": "pin1234",
}
OPERATOR_HASHES = {
    username: pwd_context.hash(password) if pwd_context else password
    for username, password in OPERATORS.items()
}

# DESPUÉS:
OPERATOR_HASHES = {}
admin_hash = os.getenv("SIGNBRIDGE_ADMIN_HASH", "").strip()
op_hash = os.getenv("[REDACTADO: credencial expuesta]_HASH", "").strip()

if admin_hash:
    OPERATOR_HASHES["admin"] = admin_hash
if op_hash:
    OPERATOR_HASHES["OP-9482"] = op_hash

if not OPERATOR_HASHES:
    raise RuntimeError(
        "No hay operadores configurados. "
        "Configura SIGNBRIDGE_ADMIN_HASH en .env"
    )
```

### Tarea 1.3: Hacer JWT_SECRET_KEY obligatoria
**Tiempo:** 30 minutos  
**Riesgo eliminado:** SEC-002 (CRÍTICO)

```python
# ANTES (api_server.py:159):
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "cambia-esto-en-produccion-signbridge")

# DESPUÉS:
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "").strip()
if not SECRET_KEY:
    raise RuntimeError(
        "JWT_SECRET_KEY es requerida. "
        "Genera una con: python -c \"import secrets; print(secrets.token_hex(32))\""
    )
```

**Agregar al .env:**
```
# Generar con: python -c "import secrets; print(secrets.token_hex(32))"
JWT_SECRET_KEY=<VALOR_GENERADO>
```

### Tarea 1.4: Agregar autenticación a /train y /reset
**Tiempo:** 1 hora  
**Riesgo eliminado:** SEC-003 (CRÍTICO)

```python
# ANTES (api_server.py:907-909):
@app.post("/train")
@app.post("/api/train")
def train_model(algorithm: str = "random_forest"):

# DESPUÉS:
@app.post("/train")
@app.post("/api/train")
def train_model(
    algorithm: str = "random_forest",
    _: str = Depends(require_operator_token)
):
```

```python
# ANTES (api_server.py:1029-1031):
@app.delete("/reset")
@app.delete("/api/reset")
def reset_data():

# DESPUÉS:
@app.delete("/reset")
@app.delete("/api/reset")
def reset_data(_: str = Depends(require_operator_token)):
```

### Tarea 1.5: Corregir Dockerfile.api
**Tiempo:** 30 minutos  
**Riesgo eliminado:** INFRA-001 (CRÍTICO)

```dockerfile
# Agregar DESPUÉS de las líneas COPY existentes:
COPY backend/ ./backend/
COPY assets/ ./assets/
RUN mkdir -p /app/logs /app/models_history /app/data
```

### Tarea 1.6: Eliminar credenciales del README.md
**Tiempo:** 30 minutos  
**Riesgo eliminado:** DOC-001, SEC-001

Reemplazar cualquier sección con credenciales por:
```markdown
## Acceso al sistema
Las credenciales se configuran durante la instalación.
Ver INSTALACION.md para instrucciones completas.
```

---

## DÍA 2: CORRECCIONES DE CÓDIGO Y PRUEBAS DE VERIFICACIÓN

### Tarea 2.1: Eliminar código muerto en api_server.py
**Tiempo:** 30 minutos  
**Riesgo eliminado:** CODE-001 (ALTO)

Eliminar las líneas 937-1089 de api_server.py (código tras el `return` del bloque `train_model`). Verificar que la funcionalidad de entrenamiento sigue funcionando con `ModelManager`.

### Tarea 2.2: Implementar test de seguridad que detecta los bugs corregidos
**Tiempo:** 1 hora

Crear archivo `tests/test_security_audit.py`:

```python
"""
Tests de seguridad — Detectan regressions de bugs críticos.
Todos deben pasar después de la Fase 0 de correcciones.
"""
import pytest
from fastapi.testclient import TestClient
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

from api_server import app

client = TestClient(app)


class TestSecurityCorrigido:

    def test_train_endpoint_requiere_autenticacion(self):
        """SEC-003: /api/train debe exigir token de operador."""
        res = client.post("/api/train?algorithm=random_forest")
        assert res.status_code == 401, (
            f"REGRESION SEC-003: /api/train devolvio {res.status_code} sin auth."
        )

    def test_reset_endpoint_requiere_autenticacion(self):
        """SEC-003: /api/reset debe exigir token de operador."""
        res = client.delete("/api/reset")
        assert res.status_code == 401, (
            f"REGRESION SEC-003: /api/reset devolvio {res.status_code} sin auth."
        )

    def test_token_forjado_es_rechazado(self):
        """SEC-002: Token forjado con clave incorrecta debe ser rechazado."""
        fake_token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbiJ9.FAKE_SIGNATURE"
        res = client.get("/api/auth/me",
                         headers={"Authorization": f"Bearer {fake_token}"})
        assert res.status_code == 401

    def test_capture_requiere_autenticacion(self):
        """Captura de datos debe exigir token."""
        res = client.post("/api/capture",
                          json={"label": "TEST", "landmarks": [0.1] * 126})
        assert res.status_code == 401

    def test_login_campos_vacios_rechazado(self):
        """Login con campos vacíos debe ser rechazado."""
        res = client.post("/api/auth/token",
                          data={"username": "", "password": ""})
        assert res.status_code == 401

    def test_login_credenciales_invalidas_rechazado(self):
        """Login con credenciales incorrectas debe ser rechazado."""
        res = client.post("/api/auth/token",
                          data={"username": "admin", "password": "password_incorrecta"})
        assert res.status_code == 401

    def test_landmarks_invalidos_rechazados(self):
        """Landmarks con tamaño incorrecto deben ser rechazados."""
        # Sin autenticación primero (debe dar 401 o 422, no 200)
        res = client.post("/api/predict",
                          json={"landmarks": [0.1] * 10})  # 10 != 63 ni 126
        assert res.status_code in (401, 422)


class TestSeguridadWS:
    def test_ws_predict_existe(self):
        """WebSocket de predicción debe existir (autenticación pendiente en v2.0)."""
        # Este test verifica que el WS arranca; la autenticación se agrega en Fase 1
        with client.websocket_connect("/api/ws/predict") as ws:
            ws.send_json({"landmarks": [0.0] * 126})
            data = ws.receive_json()
            assert "prediction" in data or "error" in data
```

### Tarea 2.3: Ejecutar todos los tests para confirmar que las correcciones no rompieron nada
**Tiempo:** 30 minutos

```bash
python -m pytest tests/ -v --tb=short
# Todos los 7 tests originales + los nuevos de seguridad deben pasar
```

### Tarea 2.4: Corregir docker-compose.yml
**Tiempo:** 30 minutos  
**Riesgo eliminado:** SEC-002 en Docker

```yaml
# ANTES:
- JWT_SECRET_KEY=cambia-esto-en-produccion-signbridge

# DESPUÉS (requiere .env con JWT_SECRET_KEY definida):
- JWT_SECRET_KEY=${JWT_SECRET_KEY:?JWT_SECRET_KEY no esta configurada. Ver .env.example}
```

---

## LISTA DE VERIFICACIÓN FINAL (CHECKLIST)

### Seguridad (OBLIGATORIO antes de cualquier uso real)
- [ ] LoginScreen.jsx: campos de usuario y contraseña vacíos por defecto
- [ ] api_server.py: sin OPERATORS dict con contraseñas en texto claro
- [ ] api_server.py: OPERATOR_HASHES cargado desde variables de entorno
- [ ] api_server.py: JWT_SECRET_KEY sin valor por defecto inseguro
- [ ] api_server.py: JWT_SECRET_KEY falla con RuntimeError si no configurada
- [ ] api_server.py: /train requiere autenticación
- [ ] api_server.py: /reset requiere autenticación
- [ ] .env: JWT_SECRET_KEY configurada con valor aleatorio de 32+ bytes
- [ ] .env: SIGNBRIDGE_ADMIN_HASH configurado con hash bcrypt real
- [ ] README.md: sin credenciales en texto claro
- [ ] Dockerfile.api: incluye COPY backend/ ./backend/
- [ ] docker-compose.yml: JWT_SECRET_KEY sin valor hardcodeado

### Pruebas (VERIFICAR después de cada corrección)
- [ ] python -m pytest tests/ -v → todos pasan
- [ ] test_security_audit.py → todos pasan
- [ ] python api_server.py → arranca sin RuntimeError
- [ ] Navegar a http://localhost:5173 → LoginScreen sin credenciales
- [ ] Intentar POST /api/reset sin token → 401 Unauthorized
- [ ] Intentar POST /api/train sin token → 401 Unauthorized
- [ ] docker build -f Dockerfile.api . → build exitoso
- [ ] docker run --rm <imagen> python -c "import api_server" → OK

---

## NOTA FINAL

Las correcciones de la Fase 0 son los ÚNICOS cambios que no requieren análisis adicional — son directos, con evidencia clara y bajo riesgo de regresión. **Completarlas antes de compartir el repositorio con alguien más o antes de hacer cualquier demostración a terceros.**

Las correcciones posteriores (Fases 1-7) requieren planificación, desarrollo y testing cuidadosos.

