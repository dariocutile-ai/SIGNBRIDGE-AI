"""Exporta el esquema OpenAPI de la API a un archivo JSON (sin arrancar el servidor).

Uso: python scripts/export_openapi.py [ruta_de_salida]
Por defecto escribe signbridge-web/src/api/openapi.json, de donde `npm run api:types` genera los tipos de TypeScript.
Usa una carpeta de datos temporal y claves aleatorias: no toca tu base de datos ni tu configuración.
"""
import json
import os
import secrets
import sys
import tempfile
from pathlib import Path

from passlib.context import CryptContext

root = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "signbridge-web" / "src" / "api" / "openapi.json"

data_dir = tempfile.mkdtemp(prefix="signbridge-openapi-")
os.environ.update(
    {
        "SIGNBRIDGE_DATA_DIR": data_dir,
        "SIGNBRIDGE_LOG_DIR": str(Path(data_dir) / "logs"),
        "SIGNBRIDGE_SKIP_RUNTIME_SEED": "true",
        "JWT_SECRET_KEY": secrets.token_urlsafe(48),
        "SIGNBRIDGE_MODEL_INTEGRITY_KEY": secrets.token_urlsafe(48),
        "SIGNBRIDGE_OPERATOR_HASHES": json.dumps({"openapi": CryptContext(schemes=["bcrypt"]).hash(secrets.token_urlsafe(16))}),
    }
)
sys.path.insert(0, str(root))
os.chdir(root)

from api_server import app  # noqa: E402

output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
print(f"OpenAPI escrito en {output}")
