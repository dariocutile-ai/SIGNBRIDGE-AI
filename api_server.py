"""Punto de entrada del backend SignBridge AI.

Crea la aplicación FastAPI y la conecta con los routers de `backend/api/endpoints`.
El estado compartido (configuración, servicios, autenticación) vive en `backend/core/runtime.py`;
los nombres se reexportan aquí para mantener la compatibilidad con pruebas y scripts existentes.
"""
import os

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api.endpoints.ai import router as ai_endpoints
from backend.api.endpoints.audit import router as audit_endpoints
from backend.api.endpoints.auth import router as auth_endpoints
from backend.api.endpoints.avatar import router as avatar_endpoints
from backend.api.endpoints.browser_model import router as browser_model_endpoints
from backend.api.endpoints.capture import router as capture_endpoints
from backend.api.endpoints.dictionary import router as dictionary_endpoints
from backend.api.endpoints.nlp import router as nlp_endpoints
from backend.api.endpoints.prediction import router as prediction_endpoints
from backend.api.endpoints.sequences import router as sequences_endpoints
from backend.api.endpoints.status import model_status
from backend.api.endpoints.status import router as status_endpoints
from backend.api.endpoints.training import router as training_endpoints
from backend.api.routes.system_routes import router as system_router
from backend.api.routes.v2_router import router as v2_router
from backend.core.runtime import *  # noqa: F401,F403 - compatibilidad: api_server.<nombre>
from backend.core.runtime import (
    API_VERSION,
    Limiter,
    RateLimitExceeded,
    _rate_limit_exceeded_handler,
    get_cors_origin_regex,
    get_cors_origins,
)
from backend.services.metrics_service import MetricsService

app = FastAPI(title="SignBridge AI API", version=API_VERSION)
if Limiter:
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(RequestValidationError)
async def sanitized_validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": "La solicitud contiene datos no válidos."},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_origin_regex=get_cors_origin_regex(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


app.include_router(auth_endpoints)
app.include_router(audit_endpoints)
app.include_router(browser_model_endpoints)
app.include_router(avatar_endpoints)
app.include_router(status_endpoints)
app.include_router(dictionary_endpoints)
app.include_router(prediction_endpoints)
app.include_router(capture_endpoints)
app.include_router(sequences_endpoints)
app.include_router(training_endpoints)
app.include_router(nlp_endpoints)
app.include_router(ai_endpoints)

metrics_service = MetricsService(
    BASE_DIR,
    LOG_DIR,
    model_status_provider=model_status,
    activity_provider=get_activity_summary,
    ai_status_provider=ai_router.status,
)
app.state.settings = settings
app.state.logger = logger
app.state.settings_service = settings_service
app.state.metrics_service = metrics_service
app.state.decode_operator_token = decode_operator_token
app.state.authenticate_operator = authenticate_operator
app.state.operator_hashes = OPERATOR_HASHES
app.state.create_access_token = create_access_token
app.state.current_operator = "Operador"
app.state.ai_router = ai_router
app.state.ai_service = ai_service
app.state.predictor = predictor
app.state.model_manager = model_manager
app.state.model_file = MODEL_FILE
app.state.tensorflow_model_file = TENSORFLOW_MODEL_FILE
app.state.scaler_file = SCALER_FILE
app.state.allowed_landmark_lengths = ALLOWED_LANDMARK_LENGTHS
app.state.validate_landmarks = validate_landmarks
app.state.append_prediction_log = append_prediction_log
app.state.get_dictionary_items = get_dictionary_items
app.state.get_dataset_summary = get_dataset_summary
app.state.get_dataset_feature_count = get_dataset_feature_count
app.state.get_activity_summary = get_activity_summary
app.state.read_model_info = read_model_info
app.include_router(system_router, prefix="/api")
app.include_router(v2_router, prefix="/api/v2")


if __name__ == "__main__":
    import uvicorn

    default_host = "127.0.0.1"
    host = os.getenv("SIGNBRIDGE_HOST", default_host)
    port = int(os.getenv("SIGNBRIDGE_PORT", "8080"))
    reload_enabled = os.getenv("SIGNBRIDGE_RELOAD", "false").lower() == "true" and not IS_FROZEN

    logger.info("Starting uvicorn on %s:%s reload=%s", host, port, reload_enabled)

    uvicorn.run(
        app if IS_FROZEN else "api_server:app",
        host=host,
        port=port,
        reload=reload_enabled,
        reload_dirs=[str(SOURCE_DIR)] if reload_enabled else None,
        reload_excludes=[
            "build/*",
            "dist/*",
            "logs/*",
            "models_history/*",
            "signbridge-web/dist/*",
            "signbridge-web/node_modules/*",
            "tmp-backend-test-data/*",
            "tmp-backend-test-logs/*",
            "*.log",
            "*.keras",
            "*.pkl",
            "*.sqlite3",
        ] if reload_enabled else None,
    )
