# API

La API FastAPI mantiene `api_server.py` como entrada compatible con la aplicación React, Tauri y los comandos existentes. El esquema interactivo local está disponible en `/docs` cuando el servidor está en marcha.

## Autenticación

- `POST /api/auth/token`: inicio de sesión con `username` y `password` form-urlencoded o JSON. Devuelve un JWT firmado con HS256.
- `GET /api/auth/me`: identidad del operador autenticado.
- Las rutas de administración y datos requieren `Authorization: Bearer <token>`.
- Los WebSockets ` /api/ws/predict`, `/api/ws/metrics` y `/api/ws/ai` aceptan el token en el subprotocolo `signbridge.jwt`; se mantiene compatibilidad con el parámetro de consulta heredado.

## Rutas principales

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/health` | Health check público, sin información sensible |
| GET | `/api/model/status`, `/api/model/metrics` | Estado y métricas del modelo |
| GET | `/api/activity/summary`, `/api/stats/session`, `/api/stats/model` | Métricas y actividad local |
| GET | `/api/dictionary`, `/api/dictionary/labels` | Glosario derivado del dataset |
| POST | `/api/predict` | Inferencia sobre 63 o 126 landmarks |
| WS | `/api/ws/predict` | Inferencia en tiempo real |
| POST | `/api/capture` | Captura una muestra etiquetada de landmarks |
| POST | `/api/train?algorithm=...` | Entrenamiento autorizado y limitado por frecuencia |
| POST | `/api/sign-sequences` | Guarda una secuencia Holistic consentida y cifrada; `dataset_split` puede ser `development` o `independent_test` |
| GET | `/api/sign-sequences/summary`, `/api/sign-sequences` | Resumen y lista de secuencias guardadas |
| GET | `/api/sign-sequences/model` | Estado, métricas, matriz de confusión y versiones anteriores válidas |
| POST | `/api/sign-sequences/train` | Entrena con validación separada por participante |
| POST | `/api/sign-sequences/model/rollback` | Restaura la versión dinámica anterior con firma válida |
| POST | `/api/sign-sequences/predict` | Inferencia de una secuencia temporal; no la guarda |
| DELETE | `/api/sign-sequences/{sequence_id}` | Elimina una captura y los modelos derivados |
| DELETE | `/api/reset` | Copia de seguridad y restablecimiento de artefactos activos |
| POST | `/api/nlp/correct` | Corrección local de texto |
| GET/PUT | `/api/settings` | Consulta y actualiza ajustes permitidos |
| GET | `/api/system/metrics` | Telemetría local del servicio |
| GET/POST | `/api/ai/status`, `/api/ai/chat` | Estado y asistencia multi proveedor |
| DELETE | `/api/ai/history` | Borra, por solicitud explícita autenticada, memoria persistida del chat y caché en memoria |

Las rutas equivalentes versionadas están bajo `/api/v2` para autenticación, IA, glosario, modelo, predicción y entrenamiento. Los códigos 401/422/429/500 usan mensajes sanitizados. Los límites de tamaño y validaciones se aplican antes de operaciones costosas.

Las capturas usan `development` por defecto para conservar compatibilidad. Asigna a cada firmante un solo grupo: cambiar de grupo para un código ya usado devuelve `409`. El valor se guarda cifrado junto a los landmarks; no requiere migrar SQLite. La prueba independiente no participa en el ajuste del modelo.

## WebSocket

Al abrir el WebSocket, el cliente ofrece los subprotocolos `signbridge.jwt` y el JWT. El servidor valida antes de aceptar la conexión y elige el primer subprotocolo como respuesta. La compatibilidad de token en query se conserva temporalmente para clientes existentes; los nuevos clientes deben usar el subprotocolo.

## Entrenamiento en segundo plano y avatar

| Método y ruta | Rol mínimo | Descripción |
|---|---|---|
| `POST /api/train/jobs?algorithm=` | admin | Encola un entrenamiento (202). Responde 409 si ya hay uno en curso y 422 si el algoritmo no existe |
| `GET /api/train/jobs` | cualquiera | Trabajos recientes y el activo (estado en vivo, solo mientras el servidor está activo) |
| `GET /api/train/jobs/{id}` | cualquiera | Estado de un trabajo (`queued`, `running`, `succeeded`, `failed`) |
| `GET /api/train/runs?limit=` | cualquiera | Historial permanente de entrenamientos (`training_runs`) para comparar versiones |
| `GET/POST /api/avatar/clips`, `POST …/{id}/validate`, `DELETE …/{id}` | ver `docs/AVATAR.md` | Biblioteca de señas del avatar |
| `GET /api/audit` | admin | Bitácora de auditoría |
| `GET /api/model/browser` | cualquiera | Estado y metadatos (huella SHA-256, clases, umbral) del modelo ONNX para el navegador |
| `GET /api/model/browser/file` | cualquiera | Descarga del `.onnx` con `ETag` (la huella); solo modelos de scikit-learn |
| `POST /api/predictions/record` | operador | Registra una predicción local: solo etiqueta, confianza y tiempo (rechaza campos extra, p. ej. landmarks) |

`POST /api/train` (síncrono) se mantiene por compatibilidad.
