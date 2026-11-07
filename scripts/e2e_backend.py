"""Backend aislado para pruebas de extremo a extremo (Playwright).

Levanta la API en un puerto propio, con una carpeta de datos temporal y dos operadores de PRUEBA:
`admin-e2e` (administrador) y `lector-e2e` (solo lectura). Las credenciales solo existen en este
proceso y nunca se usan fuera de las pruebas.

Uso: python scripts/e2e_backend.py [puerto]
"""
import json
import os
import secrets
import sys
import tempfile
from pathlib import Path

from passlib.context import CryptContext

E2E_PASSWORD = "e2e-test-password-123"  # solo para este backend temporal

root = Path(__file__).resolve().parents[1]
port = sys.argv[1] if len(sys.argv) > 1 else "8091"
data_dir = Path(tempfile.mkdtemp(prefix="signbridge-e2e-"))
hashed = CryptContext(schemes=["bcrypt"]).hash(E2E_PASSWORD)

os.environ.update(
    {
        "SIGNBRIDGE_HOST": "127.0.0.1",
        "SIGNBRIDGE_PORT": port,
        "SIGNBRIDGE_DATA_DIR": str(data_dir),
        "SIGNBRIDGE_LOG_DIR": str(data_dir / "logs"),
        "SIGNBRIDGE_SKIP_RUNTIME_SEED": "true",
        "JWT_SECRET_KEY": secrets.token_urlsafe(48),
        "SIGNBRIDGE_MODEL_INTEGRITY_KEY": secrets.token_urlsafe(48),
        "SIGNBRIDGE_OPERATOR_HASHES": json.dumps({"admin-e2e": hashed, "lector-e2e": hashed}),
        "SIGNBRIDGE_OPERATOR_ROLES": json.dumps({"admin-e2e": "admin", "lector-e2e": "viewer"}),
        "SIGNBRIDGE_CORS_ORIGINS": "http://localhost:5175,http://127.0.0.1:5175",
        "SIGNBRIDGE_ALLOW_EXTERNAL_AI": "false",
    }
)

sys.path.insert(0, str(root))
os.chdir(root)

import uvicorn  # noqa: E402

from api_server import app  # noqa: E402
from backend.core import runtime  # noqa: E402

# Las pruebas inician sesión muchas veces seguidas; el límite de 10 inicios por minuto (que sí rige en
# producción) las bloquearía. Solo se desactiva en este backend temporal.
if hasattr(runtime.limiter, "enabled"):
    runtime.limiter.enabled = False

uvicorn.run(app, host="127.0.0.1", port=int(port), log_level="warning")
