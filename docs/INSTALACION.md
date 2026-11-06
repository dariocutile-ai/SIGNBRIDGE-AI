# Instalación local

## Requisitos

- Python 3.11 en Windows, Linux o macOS.
- Node.js compatible con Vite 8 (Node 22 recomendado para Docker).
- Cámara con permisos de navegador para usar el reconocimiento.
- Los scripts actuales de MediaPipe se descargan de jsDelivr; la primera carga de la cámara requiere conectividad.

## Configurar credenciales

1. Copia `.env.example` como `.env` en la raíz.
2. Genera dos secretos independientes con `python -c "import secrets; print(secrets.token_hex(32))"`: uno para `JWT_SECRET_KEY` y otro para `SIGNBRIDGE_MODEL_INTEGRITY_KEY`.
3. Ejecuta `python scripts/create_operator_hash.py` en una terminal interactiva y guarda la línea impresa en `.env`. La contraseña solo se solicita en esa terminal y se almacena como bcrypt.
4. No uses los marcadores `REPLACE_*` ni reutilices claves antiguas.

## Arranque

En una terminal de la raíz: `python -m pip install -r requirements.txt` y luego `python api_server.py`.

En otra terminal: `cd signbridge-web`, `npm ci`, `npm run dev`. Abre `http://localhost:5173/app`.

La API inicia en `http://127.0.0.1:8080`. `/health` es público para comprobaciones de disponibilidad. El resto de rutas operativas requiere un JWT.

## Docker

Con Docker y Docker Compose instalados, una configuración `.env` válida y los recursos locales de datos, ejecuta `docker compose up --build`. API y frontend publican puertos enlazados a loopback. El volumen `signbridge-data` conserva los datos del contenedor; los archivos locales disponibles se montan de solo lectura como semillas y se copian únicamente cuando el volumen aún está vacío.

Docker no se pudo construir ni arrancar en el entorno de esta implementación porque Docker CLI no está instalado. Debe verificarse en una máquina con Docker antes de distribuir.

## Copias de seguridad y recuperación

- Antes de una operación de restablecimiento, la API crea una copia en `reset_backups/` y no elimina SQLite, logs de predicción ni `models_history/`.
- El entrenamiento guarda copias de los artefactos existentes antes de reemplazarlos.
- Protege `.env`, `signbridge.sqlite3`, `datos_senas.csv`, modelos y carpetas de historial con copias externas cifradas apropiadas.
- Un modelo antiguo sin manifiesto HMAC confiable queda presente, pero no se carga. Para recuperar inferencia se debe validar su origen fuera de banda o entrenar un modelo nuevo con la clave configurada.
