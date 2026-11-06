import json
import logging
import os
import re
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from time import perf_counter
from typing import Literal
from uuid import uuid4

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
import jwt  # PyJWT — replaces abandoned python-jose (CVE fix I-12)
from jwt.exceptions import PyJWTError as JWTError
from pydantic import BaseModel, ConfigDict, Field

try:
    from slowapi import Limiter, _rate_limit_exceeded_handler
    from slowapi.errors import RateLimitExceeded
    from slowapi.util import get_remote_address
except Exception:  # pragma: no cover - graceful fallback for local classrooms without slowapi.
    Limiter = None
    RateLimitExceeded = None
    _rate_limit_exceeded_handler = None
    get_remote_address = None

from ai_assistant import AINaturalLanguage
from backend.ai.ai_cache import AICache
from backend.ai.ai_router import AIRouter
from backend.ai.context_manager import SignContextManager
from backend.ai.memory_manager import MemoryManager
from backend.ai.prompt_manager import PromptManager
from backend.ai.sequence_model import SignSequenceModel, SequenceModelError
from backend.api.routes.system_routes import router as system_router
from backend.api.routes.v2_router import router as v2_router
from backend.config.settings import load_settings
from backend.database.sqlite_store import SQLiteStore
from backend.realtime.connection_manager import ConnectionManager
from backend.services.ai_service import AIService
from backend.services.metrics_service import MetricsService
from backend.services.settings_service import SettingsService
from backend.security.auth import get_websocket_token, load_jwt_secret, load_operator_hashes, login_operator
from backend.security.sequence_crypto import (
    SequenceEncryptionError,
    encrypt_sequence_payload,
    participant_digest,
)
from backend.utils.logging_config import configure_professional_logging
from model_manager import ModelManager
from predictor import SignPredictor


app = FastAPI(title="SignBridge AI API", version="2.1")


@app.exception_handler(RequestValidationError)
async def sanitized_validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": "La solicitud contiene datos no válidos."},
    )

SOURCE_DIR = Path(__file__).resolve().parent
load_dotenv(SOURCE_DIR / ".env", override=False)
IS_FROZEN = getattr(sys, "frozen", False)
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", SOURCE_DIR)).resolve() if IS_FROZEN else SOURCE_DIR
EXECUTABLE_DIR = Path(sys.executable).resolve().parent if IS_FROZEN else SOURCE_DIR


def get_default_data_dir() -> Path:
    configured = os.getenv("SIGNBRIDGE_DATA_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()

    if not IS_FROZEN:
        return SOURCE_DIR

    if os.name == "nt":
        root = Path(os.getenv("APPDATA") or (Path.home() / "AppData" / "Roaming"))
        return root / "SignBridge AI" / "backend"

    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "SignBridge AI" / "backend"

    root = Path(os.getenv("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    return root / "signbridge-ai" / "backend"


BASE_DIR = get_default_data_dir()
LOG_DIR = Path(os.getenv("SIGNBRIDGE_LOG_DIR") or BASE_DIR / "logs").expanduser().resolve()
BASE_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR.mkdir(parents=True, exist_ok=True)
settings = load_settings(BASE_DIR, LOG_DIR)


def resolve_data_file(env_name: str, default_name: str) -> Path:
    candidate = Path(os.getenv(env_name, default_name)).expanduser()
    if candidate.is_absolute() or ".." in candidate.parts:
        raise RuntimeError(f"{env_name} must be a relative path inside SIGNBRIDGE_DATA_DIR.")
    resolved = (BASE_DIR / candidate).resolve()
    if not resolved.is_relative_to(BASE_DIR.resolve()):
        raise RuntimeError(f"{env_name} must resolve inside SIGNBRIDGE_DATA_DIR.")
    return resolved

logging.basicConfig(
    filename=LOG_DIR / "backend.log",
    level=getattr(logging, os.getenv("SIGNBRIDGE_LOG_LEVEL", "INFO").upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("signbridge.backend")
professional_loggers = configure_professional_logging(
    LOG_DIR,
    getattr(logging, os.getenv("SIGNBRIDGE_LOG_LEVEL", "INFO").upper(), logging.INFO),
)


def seed_runtime_file(name: str) -> None:
    destination = BASE_DIR / name
    if destination.exists():
        return

    for candidate in (BUNDLE_DIR / name, EXECUTABLE_DIR / name, SOURCE_DIR / name, BUNDLE_DIR / "seed" / name):
        try:
            if candidate.exists() and candidate.resolve() != destination.resolve():
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(candidate, destination)
                logger.info("Seeded runtime file %s from %s", destination, candidate)
                return
        except Exception as exc:
            logger.warning("Could not seed %s from %s: %s", name, candidate, exc)


def seed_runtime_tree(name: str) -> None:
    destination = BASE_DIR / name
    if destination.exists():
        return

    for candidate in (BUNDLE_DIR / name, EXECUTABLE_DIR / name, SOURCE_DIR / name, BUNDLE_DIR / "seed" / name):
        try:
            if candidate.exists() and candidate.is_dir() and candidate.resolve() != destination.resolve():
                shutil.copytree(candidate, destination)
                logger.info("Seeded runtime directory %s from %s", destination, candidate)
                return
        except Exception as exc:
            logger.warning("Could not seed directory %s from %s: %s", name, candidate, exc)


if os.getenv("SIGNBRIDGE_SKIP_RUNTIME_SEED", "false").lower() != "true":
    for runtime_file in (
        "datos_senas.csv",
        "modelo.pkl",
        "modelo.keras",
        "scaler.pkl",
        "model_info.json",
        "signbridge.sqlite3",
    ):
        seed_runtime_file(runtime_file)
    seed_runtime_tree("assets")
    seed_runtime_tree("models_history")

logger.info(
    "Starting SignBridge backend. frozen=%s source_dir=%s bundle_dir=%s executable_dir=%s data_dir=%s log_dir=%s",
    IS_FROZEN,
    SOURCE_DIR,
    BUNDLE_DIR,
    EXECUTABLE_DIR,
    BASE_DIR,
    LOG_DIR,
)

DATA_FILE = resolve_data_file("SIGNBRIDGE_DATA_FILE", "datos_senas.csv")
MODEL_FILE = resolve_data_file("SIGNBRIDGE_MODEL_FILE", "modelo.pkl")
TENSORFLOW_MODEL_FILE = resolve_data_file("SIGNBRIDGE_TENSORFLOW_MODEL_FILE", "modelo.keras")
SCALER_FILE = resolve_data_file("SIGNBRIDGE_SCALER_FILE", "scaler.pkl")
MODEL_INFO_FILE = resolve_data_file("SIGNBRIDGE_MODEL_INFO_FILE", "model_info.json")
SEQUENCE_MODEL_FILE = resolve_data_file("SIGNBRIDGE_SEQUENCE_MODEL_FILE", "sign_sequences.keras")
PREDICTION_LOG_FILE = resolve_data_file("SIGNBRIDGE_PREDICTION_LOG_FILE", "logs/predictions.csv")
ALLOWED_LANDMARK_LENGTHS = {63, 126}
SECRET_KEY = load_jwt_secret(os.getenv("JWT_SECRET_KEY"))
ALGORITHM = "HS256"
JWT_ISSUER = "signbridge-ai"
JWT_AUDIENCE = "signbridge-ai-api"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))
if not 1 <= ACCESS_TOKEN_EXPIRE_MINUTES <= 1440:
    raise RuntimeError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 1 and 1440.")

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token", auto_error=False)
OPERATOR_HASHES = load_operator_hashes(os.getenv("SIGNBRIDGE_OPERATOR_HASHES"))
MODEL_INTEGRITY_KEY = os.getenv("SIGNBRIDGE_MODEL_INTEGRITY_KEY", "").strip()

if Limiter:
    limiter = Limiter(key_func=get_remote_address)
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
else:
    class _NoopLimiter:
        def limit(self, *_args, **_kwargs):
            def decorator(func):
                return func

            return decorator

    limiter = _NoopLimiter()

predictor = SignPredictor(
    MODEL_FILE,
    SCALER_FILE,
    MODEL_INFO_FILE,
    TENSORFLOW_MODEL_FILE,
    integrity_key=MODEL_INTEGRITY_KEY,
)
nlp_engine = AINaturalLanguage()
model_manager = ModelManager(
    str(DATA_FILE),
    str(MODEL_FILE),
    str(SCALER_FILE),
    str(TENSORFLOW_MODEL_FILE),
    integrity_key=MODEL_INTEGRITY_KEY,
)
model_manager.metadata_file = str(MODEL_INFO_FILE)
model_manager.history_dir = str(BASE_DIR / "models_history")
sqlite_store = SQLiteStore(BASE_DIR / "signbridge.sqlite3")
sequence_model = SignSequenceModel(sqlite_store, SEQUENCE_MODEL_FILE, MODEL_INTEGRITY_KEY, logger=logger)
settings_service = SettingsService(sqlite_store)
memory_manager = MemoryManager(BASE_DIR / "signbridge.sqlite3")
prompt_manager = PromptManager()
ai_router = AIRouter(
    prompt_manager=prompt_manager,
    memory_manager=memory_manager,
    cache=AICache(
        ttl_seconds=int(os.getenv("SIGNBRIDGE_AI_CACHE_TTL", "900")),
        max_items=int(os.getenv("SIGNBRIDGE_AI_CACHE_MAX_ITEMS", "256")),
    ),
    logger=professional_loggers["ai"],
)
sign_context_manager = SignContextManager(
    pause_seconds=float(os.getenv("SIGNBRIDGE_SIGN_BUFFER_PAUSE_SECONDS", "2.6")),
    repeat_window_seconds=float(os.getenv("SIGNBRIDGE_SIGN_REPEAT_WINDOW_SECONDS", "0.8")),
)
ws_manager = ConnectionManager()
ai_service = AIService(ai_router, sign_context_manager, sqlite_store)


def authenticate_operator(username: str, password: str) -> str | None:
    stored_password = OPERATOR_HASHES.get(username)
    from backend.security.auth import verify_password

    if not stored_password or not verify_password(password, stored_password):
        return None
    return username


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    now = datetime.now(timezone.utc)
    to_encode = {
        **data,
        "iat": int(now.timestamp()),
        "exp": int((now + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))).timestamp()),
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
    }
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def decode_operator_token(token: str | None) -> str | None:
    if not token:
        return None
    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
        now = datetime.now(timezone.utc).timestamp()
        if not isinstance(payload.get("iat"), (int, float)) or payload["iat"] > now + 60:
            return None
        if not isinstance(payload.get("exp"), (int, float)) or payload["exp"] <= now:
            return None
        username = payload.get("sub")
        return username if isinstance(username, str) and username in OPERATOR_HASHES else None
    except (JWTError, TypeError, ValueError, KeyError):
        return None


def require_operator_token(
    authorization: str | None = Header(default=None),
    bearer_token: str | None = Depends(oauth2_scheme),
) -> str:
    token = bearer_token
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    operator = decode_operator_token(token)
    if operator:
        return operator

    raise HTTPException(status_code=401, detail="Token de operador invalido o expirado.")


def get_cors_origins() -> list[str]:
    origins = os.getenv(
        "SIGNBRIDGE_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,http://tauri.localhost,https://tauri.localhost,tauri://localhost,asset://localhost",
    )
    return [origin.strip() for origin in origins.split(",") if origin.strip()]


def get_cors_origin_regex() -> str | None:
    regex = os.getenv(
        "SIGNBRIDGE_CORS_ORIGIN_REGEX",
        r"^(tauri|asset|http|https)://(localhost|127\.0\.0\.1|tauri\.localhost)(:\d+)?$",
    ).strip()
    return regex or None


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


class LandmarksData(BaseModel):
    landmarks: list[float] = Field(min_length=63, max_length=126)


class CaptureData(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    landmarks: list[float] = Field(min_length=63, max_length=126)


class HolisticSequenceFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timestamp_ms: int = Field(ge=0, le=8000)
    hands: list[float] = Field(min_length=126, max_length=126)
    pose: list[float] = Field(min_length=99, max_length=99)
    face: list[float] = Field(min_length=1434, max_length=1434)
    face_blendshapes: list[float] = Field(min_length=52, max_length=52)
    hand_count: int = Field(ge=0, le=2)
    face_visible: bool
    pose_visible: bool
    blendshapes_visible: bool


class SignSequenceData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=80)
    participant_code: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    consent_to_store: bool = False
    dataset_split: Literal["development", "independent_test"] = "development"
    frames: list[HolisticSequenceFrame] = Field(min_length=12, max_length=120)


class SignSequencePredictionData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    frames: list[HolisticSequenceFrame] = Field(min_length=12, max_length=120)


class TextData(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class AIChatData(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    provider: str = Field(default="auto", pattern="^(auto|offline|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)
    session_id: str = Field(default="default", min_length=1, max_length=100)
    profile: str = Field(default="chat", max_length=40)
    context: str = Field(default="", max_length=8000)
    use_cache: bool = True


class AISignPhraseData(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    provider: str = Field(default="auto", pattern="^(auto|offline|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)
    session_id: str = Field(default="default", min_length=1, max_length=100)
    context: str = Field(default="", max_length=8000)
    use_cache: bool = True


class SignBufferData(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    session_id: str = Field(default="default", min_length=1, max_length=100)


@app.post("/auth/token")
@app.post("/api/auth/token")
@limiter.limit("10/minute")
async def login_for_access_token(request: Request):
    return await login_operator(request, OPERATOR_HASHES, create_access_token)


@app.get("/auth/me")
@app.get("/api/auth/me")
def auth_me(operator: str = Depends(require_operator_token)):
    return {
        "operator": operator,
        "last_session": datetime.now().isoformat(timespec="seconds"),
        "role": "Operador",
    }


def validate_landmarks(landmarks: list[float]) -> None:
    if len(landmarks) not in ALLOWED_LANDMARK_LENGTHS:
        raise HTTPException(
            status_code=422,
            detail=(
                "Formato invalido: se esperaban 63 valores para 1 mano "
                "o 126 valores para 2 manos."
            ),
        )
    try:
        valid_numbers = np.isfinite(np.asarray(landmarks, dtype=np.float64)).all()
    except (TypeError, ValueError, OverflowError):
        valid_numbers = False
    if not valid_numbers:
        raise HTTPException(status_code=422, detail="Los landmarks deben contener únicamente números finitos.")


def validate_holistic_sequence(frames: list[HolisticSequenceFrame]) -> tuple[int, dict[str, float]]:
    timestamps = [frame.timestamp_ms for frame in frames]
    duration_ms = timestamps[-1] - timestamps[0]
    if duration_ms < 700 or duration_ms > 8000:
        raise HTTPException(status_code=422, detail="La grabación debe durar entre 0,7 y 8 segundos.")
    if any(right <= left for left, right in zip(timestamps, timestamps[1:])):
        raise HTTPException(status_code=422, detail="Los tiempos de los fotogramas no son válidos.")
    if any((right - left) > 600 for left, right in zip(timestamps, timestamps[1:])):
        raise HTTPException(status_code=422, detail="Se perdieron demasiados fotogramas; repite la grabación.")

    frame_count = len(frames)
    quality = {
        "hands_coverage": sum(frame.hand_count > 0 for frame in frames) / frame_count,
        "pose_coverage": sum(frame.pose_visible for frame in frames) / frame_count,
        "face_coverage": sum(frame.face_visible and frame.blendshapes_visible for frame in frames) / frame_count,
    }
    if quality["hands_coverage"] < 0.8:
        raise HTTPException(status_code=422, detail="No se vieron las manos con suficiente continuidad. Repite la seña con ambas manos dentro del marco.")
    if quality["pose_coverage"] < 0.65:
        raise HTTPException(status_code=422, detail="No se detectó suficiente postura del cuerpo. Aleja la cámara para incluir el torso.")
    if quality["face_coverage"] < 0.65:
        raise HTTPException(status_code=422, detail="No se detectó suficiente información facial. Asegura que el rostro esté iluminado y visible.")

    try:
        finite = all(
            np.isfinite(np.asarray(block, dtype=np.float64)).all()
            for frame in frames
            for block in (frame.hands, frame.pose, frame.face, frame.face_blendshapes)
        )
    except (TypeError, ValueError, OverflowError):
        finite = False
    if not finite:
        raise HTTPException(status_code=422, detail="La grabación contiene valores de landmarks no válidos.")
    return duration_ms, quality


def get_dataset_feature_count() -> int | None:
    if not DATA_FILE.exists():
        return None

    header = pd.read_csv(DATA_FILE, nrows=0)
    return max(len(header.columns) - 1, 0)


def get_dataset_summary() -> dict:
    if not DATA_FILE.exists():
        return {
            "dataset_exists": False,
            "dataset_samples": 0,
            "dataset_classes": 0,
            "dataset_labels": [],
            "dataset_label_distribution": {},
            "dataset_min_samples_per_class": 0,
            "dataset_max_samples_per_class": 0,
            "dataset_balance_ratio": 0,
        }

    try:
        df = pd.read_csv(DATA_FILE)
        if "clase" not in df.columns:
            return {
                "dataset_exists": True,
                "dataset_samples": len(df),
                "dataset_classes": 0,
                "dataset_labels": [],
                "dataset_label_distribution": {},
                "dataset_min_samples_per_class": 0,
                "dataset_max_samples_per_class": 0,
                "dataset_balance_ratio": 0,
            }

        labels = df["clase"].dropna().astype(str)
        distribution = labels.value_counts().to_dict()
        min_samples = int(min(distribution.values())) if distribution else 0
        max_samples = int(max(distribution.values())) if distribution else 0
        return {
            "dataset_exists": True,
            "dataset_samples": len(df),
            "dataset_classes": int(labels.nunique()),
            "dataset_labels": dict(list(distribution.items())[:12]),
            "dataset_label_distribution": distribution,
            "dataset_min_samples_per_class": min_samples,
            "dataset_max_samples_per_class": max_samples,
            "dataset_balance_ratio": round(min_samples / max_samples, 4) if max_samples else 0,
        }
    except Exception:
        logger.exception("Dataset summary failed")
        return {
            "dataset_exists": True,
            "dataset_samples": 0,
            "dataset_classes": 0,
            "dataset_labels": [],
            "dataset_label_distribution": {},
            "dataset_min_samples_per_class": 0,
            "dataset_max_samples_per_class": 0,
            "dataset_balance_ratio": 0,
            "dataset_error": "No se pudo leer el resumen del dataset.",
        }


def read_model_info() -> dict:
    if not MODEL_INFO_FILE.exists():
        return derive_model_metrics()

    try:
        with open(MODEL_INFO_FILE, "r", encoding="utf-8") as f:
            return normalize_model_info(json.load(f))
    except Exception:
        logger.exception("Model metadata could not be read")
        return {"metrics_error": "No se pudieron leer las métricas del modelo."}


def normalize_model_info(info: dict) -> dict:
    if not info:
        return {}

    accuracy_percent = info.get("precision_global_porcentaje")
    accuracy = info.get("accuracy")
    if accuracy is None and accuracy_percent is not None:
        accuracy = round(float(accuracy_percent) / 100, 4)

    classes = info.get("classes") or info.get("clases_aprendidas") or []
    class_counts = info.get("class_counts") or {}
    if not class_counts and classes:
        class_counts = {label: None for label in classes}

    has_valid_evaluation = bool(info.get("evaluation_method"))
    evaluation_status = info.get("evaluation_status") or (
        "legacy_metric_unverified" if not has_valid_evaluation else "holdout_provisional"
    )
    if not has_valid_evaluation:
        accuracy = None
        accuracy_percent = None

    return {
        **info,
        "trained_at": info.get("trained_at") or info.get("fecha_entrenamiento"),
        "training_seconds": info.get("training_seconds") or info.get("tiempo_entrenamiento_segundos"),
        "accuracy": accuracy,
        "accuracy_percent": accuracy_percent if accuracy_percent is not None else (round(accuracy * 100, 2) if accuracy is not None else None),
        "evaluation_status": evaluation_status,
        "evaluation_note": (
            info.get("evaluation_note")
            or ("Métrica histórica no comparable: el método anterior pudo mezclar muestras derivadas entre los conjuntos." if not has_valid_evaluation else None)
        ),
        "classification_report": (
            info.get("classification_report") or info.get("metricas_detalladas_por_sena") or {}
        ) if has_valid_evaluation else {},
        "confusion_matrix": info.get("confusion_matrix") if has_valid_evaluation else {"labels": [], "matrix": []},
        "samples": info.get("samples") or info.get("muestras_originales"),
        "processed_samples": info.get("processed_samples") or info.get("muestras_procesadas_totales"),
        "classes": classes,
        "class_counts": class_counts,
        "important_landmarks": info.get("important_landmarks") or info.get("xai_puntos_clave_importantes") or {},
        "model_state": info.get("model_state") or info.get("estado_modelo"),
    }


def derive_model_metrics() -> dict:
    if not predictor.is_ready():
        return {}
    dataset_summary = get_dataset_summary()
    active_model_file = predictor.active_model_file or MODEL_FILE
    return {
        "trained_at": datetime.fromtimestamp(active_model_file.stat().st_mtime).isoformat()
        if active_model_file.exists()
        else None,
        "model_backend": predictor.model_backend,
        "model_type": "TensorFlowKeras" if predictor.model_backend == "tensorflow" else type(predictor.model).__name__,
        "features": predictor.expected_features,
        "samples": dataset_summary.get("dataset_samples"),
        "classes": dataset_summary.get("dataset_labels", []),
        "accuracy": None,
        "accuracy_percent": None,
        "test_samples": 0,
        "train_samples": dataset_summary.get("dataset_samples"),
        "evaluation_status": "not_evaluated",
        "evaluation_note": "No hay un conjunto de evaluación separado; no se deriva precisión del dataset de entrenamiento.",
        "classification_report": {},
        "confusion_matrix": {"labels": [], "matrix": []},
    }


def write_model_info(info: dict) -> None:
    with open(MODEL_INFO_FILE, "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2, ensure_ascii=False)


def append_prediction_log(prediction: str | None, probability: float, features_count: int, inference_ms: float) -> None:
    if not settings_service.get_app_settings().get("log_predictions", True):
        return

    PREDICTION_LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
    row = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "prediction": prediction or "",
        "probability": round(float(probability), 6),
        "features_count": features_count,
        "inference_ms": round(float(inference_ms), 2),
        "accepted": bool(prediction),
    }
    try:
        sqlite_store.record_detection(
            prediction or "",
            confidence=float(probability),
            inference_ms=float(inference_ms),
        )
    except Exception as exc:
        professional_loggers["errors"].warning("Could not persist detection: %s", exc)
    pd.DataFrame([row]).to_csv(
        PREDICTION_LOG_FILE,
        mode="a",
        index=False,
        header=not PREDICTION_LOG_FILE.exists(),
    )


def get_activity_summary() -> dict:
    if not PREDICTION_LOG_FILE.exists():
        return {
            "total_predictions": 0,
            "accepted_predictions": 0,
            "average_probability": 0,
            "average_latency_ms": 0,
            "top_predictions": {},
            "recent_predictions": [],
        }

    try:
        df = pd.read_csv(PREDICTION_LOG_FILE)
        if df.empty:
            return {
                "total_predictions": 0,
                "accepted_predictions": 0,
                "average_probability": 0,
                "average_latency_ms": 0,
                "top_predictions": {},
                "recent_predictions": [],
            }

        accepted = df[df.get("accepted", False).astype(bool)] if "accepted" in df.columns else df
        return {
            "total_predictions": int(len(df)),
            "accepted_predictions": int(len(accepted)),
            "average_probability": round(float(df["probability"].mean()), 4) if "probability" in df else 0,
            "average_latency_ms": round(float(df["inference_ms"].mean()), 2) if "inference_ms" in df else 0,
            "top_predictions": accepted["prediction"].dropna().astype(str).value_counts().head(8).to_dict()
            if "prediction" in accepted
            else {},
            "recent_predictions": df.tail(8).fillna("").to_dict(orient="records"),
        }
    except Exception:
        logger.exception("Activity summary failed")
        return {"activity_error": "No se pudo leer el resumen de actividad."}


def get_dictionary_items() -> list[dict]:
    summary = get_dataset_summary()
    labels = summary.get("dataset_label_distribution") or summary.get("dataset_labels") or {}
    if isinstance(labels, list):
        labels = {}

    items = []
    for index, (word, count) in enumerate(labels.items()):
        asset_name = None
        for candidate in (f"{word}.gif", f"{word}.png"):
            if (BASE_DIR / "assets" / "senas" / candidate).exists():
                asset_name = f"/assets/senas/{candidate}"
                break
        items.append(
            {
                "id": index + 1,
                "word": word,
                "samples": int(count),
                "category": "Entrenada",
                "asset": asset_name,
                "trained": True,
            }
        )
    return items


@app.get("/")
@app.get("/health")
@app.get("/api/health")
def read_root():
    return {
        "status": "ok",
        "message": "SignBridge AI API is available",
        "version": app.version,
    }


@app.get("/api/model/status")
def model_status(_: str = Depends(require_operator_token)):
    model_updated_at = None
    active_model_file = predictor.active_model_file or MODEL_FILE
    if active_model_file.exists():
        model_updated_at = datetime.fromtimestamp(active_model_file.stat().st_mtime).isoformat()

    return {
        "ready": predictor.is_ready(),
        "model_file": str(MODEL_FILE),
        "tensorflow_model_file": str(TENSORFLOW_MODEL_FILE),
        "active_model_file": str(active_model_file),
        "model_backend": predictor.model_backend,
        "model_exists": MODEL_FILE.exists(),
        "tensorflow_model_exists": TENSORFLOW_MODEL_FILE.exists(),
        "scaler_exists": SCALER_FILE.exists(),
        "model_updated_at": model_updated_at,
        "expected_features": predictor.expected_features,
        "dataset_features": get_dataset_feature_count(),
        "allowed_features": sorted(ALLOWED_LANDMARK_LENGTHS),
        **get_dataset_summary(),
    }


@app.get("/api/model/metrics")
def model_metrics(_: str = Depends(require_operator_token)):
    info = read_model_info()
    summary = get_dataset_summary()
    return {
        "available": bool(info),
        "model_info": info,
        "dataset": summary,
        "activity": get_activity_summary(),
    }


@app.get("/api/activity/summary")
def activity_summary(_: str = Depends(require_operator_token)):
    return get_activity_summary()


@app.get("/stats/session")
@app.get("/api/stats/session")
def get_session_stats(_: str = Depends(require_operator_token)):
    if not PREDICTION_LOG_FILE.exists():
        return {
            "total_predictions": 0,
            "signs_detected": {},
            "accuracy_avg": 0,
            "confidence_avg": None,
            "top_sign": "N/A",
            "session_start": None,
            "session_duration_min": 0,
            "recent_predictions": [],
            "confidence_timeline": [],
        }

    try:
        df = pd.read_csv(PREDICTION_LOG_FILE)
        if df.empty:
            return {
                "total_predictions": 0,
                "signs_detected": {},
                "accuracy_avg": 0,
                "confidence_avg": None,
                "top_sign": "N/A",
                "session_start": None,
                "session_duration_min": 0,
                "recent_predictions": [],
                "confidence_timeline": [],
            }

        sign_col = "sign" if "sign" in df.columns else "prediction"
        conf_col = "confidence" if "confidence" in df.columns else "probability"
        df[sign_col] = df.get(sign_col, "").fillna("").astype(str)
        accepted = df[df[sign_col].str.len() > 0]

        timestamps = pd.to_datetime(df["timestamp"], errors="coerce") if "timestamp" in df.columns else None
        session_start = timestamps.min().isoformat() if timestamps is not None and timestamps.notna().any() else None
        session_duration = 0
        if timestamps is not None and timestamps.notna().any():
            session_duration = round((timestamps.max() - timestamps.min()).total_seconds() / 60, 1)

        confidence_series = df[conf_col] if conf_col in df.columns else pd.Series(dtype=float)
        confidence_timeline = []
        if timestamps is not None and conf_col in df.columns:
            timeline_df = df.copy()
            timeline_df["time"] = timestamps.dt.strftime("%H:%M")
            timeline_df["confidence"] = pd.to_numeric(timeline_df[conf_col], errors="coerce").fillna(0) * 100
            confidence_timeline = timeline_df.tail(20)[["time", "confidence"]].to_dict(orient="records")

        signs_detected = accepted[sign_col].value_counts().head(10).to_dict() if not accepted.empty else {}
        confidence_avg = (
            round(float(pd.to_numeric(confidence_series, errors="coerce").mean()) * 100, 1)
            if conf_col in df.columns and len(df)
            else None
        )
        return {
            "total_predictions": int(len(df)),
            "signs_detected": signs_detected,
            "accuracy_avg": confidence_avg if confidence_avg is not None else 0,
            "confidence_avg": confidence_avg,
            "top_sign": next(iter(signs_detected.keys()), "N/A"),
            "session_start": session_start,
            "session_duration_min": session_duration,
            "recent_predictions": df.tail(20).fillna("").to_dict(orient="records"),
            "confidence_timeline": confidence_timeline,
        }
    except Exception:
        logger.exception("Session statistics failed")
        return {"error": "No se pudieron leer las estadísticas de sesión."}


@app.get("/stats/model")
@app.get("/api/stats/model")
def get_model_stats(_: str = Depends(require_operator_token)):
    info = read_model_info()
    if not info:
        return {"error": "modelo no entrenado", "available": False}
    return {"available": True, **info}


@app.get("/api/dictionary")
def dictionary(_: str = Depends(require_operator_token)):
    return {
        "items": get_dictionary_items(),
        "dataset": {
            **get_dataset_summary(),
            "dataset_features": get_dataset_feature_count(),
        },
    }


@app.get("/dictionary/labels")
@app.get("/api/dictionary/labels")
def dictionary_labels(_: str = Depends(require_operator_token)):
    summary = get_dataset_summary()
    distribution = summary.get("dataset_label_distribution") or {}
    return {"labels": sorted(distribution.keys())}


@app.post("/predict")
@app.post("/api/predict")
@limiter.limit("300/minute")
def predict_sign(request: Request, data: LandmarksData, _: str = Depends(require_operator_token)):
    validate_landmarks(data.landmarks)

    if not predictor.is_ready():
        return {"prediction": "Sin modelo", "probability": 0.0}

    try:
        start = perf_counter()
        prediction, probability = predictor.predict(data.landmarks)
        inference_ms = (perf_counter() - start) * 1000
        append_prediction_log(prediction, probability, len(data.landmarks), inference_ms)
        return {"prediction": prediction, "probability": probability, "inference_ms": round(inference_ms, 2)}
    except ValueError:
        raise HTTPException(status_code=422, detail="Los datos de la predicción no son válidos.") from None
    except Exception as exc:
        logger.exception("Prediction failed")
        raise HTTPException(status_code=500, detail="No se pudo procesar la predicción.") from exc


@app.websocket("/ws/predict")
@app.websocket("/api/ws/predict")
async def websocket_predict(websocket: WebSocket):
    token, selected_subprotocol = get_websocket_token(websocket)
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008, reason="Autenticación requerida.")
        return

    await websocket.accept(subprotocol=selected_subprotocol)
    logger.info("Prediction WebSocket connected: %s", websocket.client)
    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                await websocket.send_json({"error": "solicitud_invalida"})
                continue
            landmarks = data.get("landmarks", [])
            if not isinstance(landmarks, list) or len(landmarks) not in ALLOWED_LANDMARK_LENGTHS:
                logger.warning("Prediction WebSocket rejected malformed landmarks payload")
                await websocket.send_json({"error": "landmarks_invalidos"})
                continue
            try:
                validate_landmarks(landmarks)
            except HTTPException:
                await websocket.send_json({"error": "landmarks_invalidos"})
                continue

            if not predictor.is_ready():
                await websocket.send_json({"prediction": "Sin modelo", "probability": 0.0})
                continue

            start = perf_counter()
            prediction, probability = predictor.predict(landmarks)
            inference_ms = (perf_counter() - start) * 1000
            append_prediction_log(prediction, probability, len(landmarks), inference_ms)
            await websocket.send_json(
                {
                    "prediction": prediction,
                    "probability": probability,
                    "inference_ms": round(inference_ms, 2),
                }
            )
    except WebSocketDisconnect:
        logger.info("Prediction WebSocket disconnected: %s", websocket.client)
    except Exception:
        logger.exception("Prediction WebSocket failed.")
        await websocket.close(code=1011, reason="Error interno de predicción.")


@app.post("/capture")
@app.post("/api/capture")
@limiter.limit("60/minute")
def capture_sign(request: Request, data: CaptureData, _: str = Depends(require_operator_token)):
    validate_landmarks(data.landmarks)

    label = data.label.strip().upper()
    if not label or not re.fullmatch(r"[\w -]{1,80}", label, flags=re.UNICODE):
        raise HTTPException(status_code=422, detail="La etiqueta de la seña es obligatoria.")

    dataset_features = get_dataset_feature_count()
    if dataset_features is not None and dataset_features != len(data.landmarks):
        raise HTTPException(
            status_code=409,
            detail=(
                f"El dataset actual usa {dataset_features} valores por muestra, "
                f"pero esta captura tiene {len(data.landmarks)}. Reinicia el dataset "
                "o captura con el mismo modo de manos."
            ),
        )

    try:
        row = [label] + data.landmarks
        df = pd.DataFrame([row])

        with model_manager.file_lock:
            if not DATA_FILE.exists():
                headers = ["clase"] + [f"p{i}" for i in range(len(data.landmarks))]
                df.to_csv(DATA_FILE, index=False, header=headers)
            else:
                df.to_csv(DATA_FILE, mode="a", index=False, header=False)

        return {"status": "success", "message": f"Muestra guardada para {label}"}
    except Exception as exc:
        logger.exception("Dataset capture failed")
        raise HTTPException(status_code=500, detail="No se pudo guardar la muestra.") from exc


@app.post("/api/sign-sequences")
@limiter.limit("6/minute")
def capture_sign_sequence(
    request: Request,
    data: SignSequenceData,
    _: str = Depends(require_operator_token),
):
    if not data.consent_to_store:
        raise HTTPException(
            status_code=400,
            detail="Se requiere consentimiento para guardar landmarks de manos, rostro y postura.",
        )

    label = data.label.strip().upper()
    if not re.fullmatch(r"[\w -]{1,80}", label, flags=re.UNICODE):
        raise HTTPException(status_code=422, detail="La etiqueta de la seña no es válida.")

    frames = data.frames
    frame_count = len(frames)
    duration_ms, quality = validate_holistic_sequence(frames)

    try:
        signer_hash = participant_digest(data.participant_code)
        sequence_model.assert_participant_split(signer_hash, data.dataset_split)
        encrypted_payload = encrypt_sequence_payload(
            {
                "feature_version": "mediapipe-holistic-v1",
                "dataset_split": data.dataset_split,
                "frames": [frame.model_dump(mode="json") for frame in frames],
            }
        )
        sequence_id = str(uuid4())
        sqlite_store.record_sign_sequence(
            sequence_id=sequence_id,
            label=label,
            participant_hash=signer_hash,
            frame_count=frame_count,
            duration_ms=duration_ms,
            feature_version="mediapipe-holistic-v1",
            encrypted_payload=encrypted_payload,
        )
    except SequenceEncryptionError as exc:
        logger.error("Encrypted sign-sequence storage is not configured: %s", exc)
        raise HTTPException(status_code=503, detail="El almacenamiento cifrado de secuencias no está configurado.") from exc
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Sign sequence capture failed")
        raise HTTPException(status_code=500, detail="No se pudo guardar la grabación.") from exc

    return {
        "status": "success",
        "sequence_id": sequence_id,
        "label": label,
        "frames": frame_count,
        "duration_ms": duration_ms,
        "quality": {key: round(value, 3) for key, value in quality.items()},
        "encrypted": True,
    }


@app.get("/api/sign-sequences/summary")
def sign_sequence_summary(_: str = Depends(require_operator_token)):
    return sequence_model.dataset_summary()


@app.get("/api/sign-sequences")
@limiter.limit("60/minute")
def list_sign_sequences(request: Request, _: str = Depends(require_operator_token)):
    return {"sequences": sqlite_store.get_sign_sequence_records(limit=100)}


@app.get("/api/sign-sequences/model")
def sign_sequence_model_status(_: str = Depends(require_operator_token)):
    return sequence_model.status()


@app.post("/api/sign-sequences/model/rollback")
@limiter.limit("5/hour")
def rollback_sign_sequence_model(request: Request, _: str = Depends(require_operator_token)):
    try:
        return sequence_model.rollback()
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic-sign model rollback failed.")
        raise HTTPException(status_code=500, detail="No se pudo restaurar la versi\u00f3n anterior del modelo din\u00e1mico.") from exc


@app.post("/api/sign-sequences/train")
@limiter.limit("1/hour")
def train_sign_sequence_model(request: Request, _: str = Depends(require_operator_token)):
    try:
        return sequence_model.train()
    except (SequenceModelError, SequenceEncryptionError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic sign model training failed.")
        raise HTTPException(status_code=500, detail="No se pudo entrenar el modelo dinámico.") from exc


@app.post("/api/sign-sequences/predict")
@limiter.limit("60/minute")
def predict_sign_sequence(request: Request, data: SignSequencePredictionData, _: str = Depends(require_operator_token)):
    validate_holistic_sequence(data.frames)
    try:
        frames = [frame.model_dump(mode="json") for frame in data.frames]
        return sequence_model.predict(frames)
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic sign prediction failed.")
        raise HTTPException(status_code=500, detail="No se pudo reconocer la seña dinámica.") from exc


@app.delete("/api/sign-sequences/{sequence_id}")
@limiter.limit("20/minute")
def delete_sign_sequence(request: Request, sequence_id: str, _: str = Depends(require_operator_token)):
    try:
        from uuid import UUID

        normalized_id = str(UUID(sequence_id))
    except ValueError:
        raise HTTPException(status_code=422, detail="El identificador de grabación no es válido.") from None
    if not sequence_model.delete_sequence(normalized_id):
        raise HTTPException(status_code=404, detail="No se encontró esa grabación.")
    return {"status": "success", "deleted": True, "model_invalidated": True}


@app.post("/train")
@app.post("/api/train")
@limiter.limit("2/hour")
def train_model(request: Request, algorithm: str = "random_forest", _: str = Depends(require_operator_token)):
    try:
        logger.info("Training requested. algorithm=%s", algorithm)
        ok, message = model_manager.train_model(algorithm=algorithm)
        if not ok:
            logger.warning("Training rejected. algorithm=%s message=%s", algorithm, message)
            raise HTTPException(status_code=400, detail=message)
        predictor.reload()
        model_info = read_model_info()
        logger.info("Training completed. algorithm=%s backend=%s features=%s", algorithm, predictor.model_backend, predictor.expected_features)
        return {"status": "success", "message": message, "expected_features": predictor.expected_features, "metrics": model_info}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Training failed unexpectedly. algorithm=%s", algorithm)
        raise HTTPException(status_code=500, detail="No se pudo completar el entrenamiento.") from exc


@app.delete("/reset")
@app.delete("/api/reset")
@limiter.limit("3/hour")
def reset_data(request: Request, _: str = Depends(require_operator_token)):
    try:
        reset_files = (DATA_FILE, MODEL_FILE, TENSORFLOW_MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE)
        existing = [path for path in reset_files if path.exists()]
        backup_dir = None
        if existing:
            backup_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            backup_dir = BASE_DIR / "reset_backups" / backup_id
            backup_dir.mkdir(parents=True, exist_ok=False)
            for file_path in existing:
                shutil.copy2(file_path, backup_dir / file_path.name)

        for file_path in (DATA_FILE, MODEL_FILE, TENSORFLOW_MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE):
            if file_path.exists():
                file_path.unlink()

        predictor.reload()
        return {
            "status": "success",
            "message": "Dataset y modelos activos restablecidos. Se conservó una copia de seguridad.",
            "backup_id": backup_dir.name if backup_dir else None,
        }
    except Exception as exc:
        logger.exception("Dataset and model reset failed")
        raise HTTPException(status_code=500, detail="No se pudo restablecer el dataset y los modelos.") from exc


@app.post("/nlp/correct")
@app.post("/api/nlp/correct")
def correct_grammar(data: TextData, _: str = Depends(require_operator_token)):
    original = data.text.strip().upper()
    return {
        "original": data.text,
        "corrected": nlp_engine.correct_grammar(original),
        "smart_reply": nlp_engine.get_smart_reply(original),
    }


@app.get("/api/ai/status")
def ai_status(_: str = Depends(require_operator_token)):
    return {
        "status": "ready",
        **ai_router.status(),
        "memory": {"database": str(BASE_DIR / "signbridge.sqlite3")},
    }


@app.delete("/api/ai/history")
@limiter.limit("3/hour")
def clear_ai_history(request: Request, _: str = Depends(require_operator_token)):
    deleted = memory_manager.clear_all()
    ai_router.cache.clear()
    return {"status": "success", "deleted_messages": deleted}


@app.post("/api/ai/chat")
@limiter.limit("60/minute")
async def ai_chat(request: Request, data: AIChatData, _: str = Depends(require_operator_token)):
    try:
        allow_external = settings_service.get_app_settings().get("allow_external_ai", False)
        result = await ai_service.chat(data, allow_external=allow_external)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        professional_loggers["errors"].exception("AI chat failed")
        raise HTTPException(status_code=502, detail="El asistente no está disponible en este momento.") from exc


@app.post("/api/ai/sign-phrase")
@limiter.limit("90/minute")
async def ai_sign_phrase(request: Request, data: AISignPhraseData, _: str = Depends(require_operator_token)):
    local_corrected = nlp_engine.correct_grammar(data.text.strip().upper())
    try:
        result = await ai_router.generate(
            user_text=data.text,
            profile="sign_correction",
            provider=data.provider,
            model=data.model,
            session_id=data.session_id,
            context=data.context,
            use_cache=data.use_cache,
            allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
        )
        return {
            "original": data.text,
            "corrected": result["text"],
            "local_corrected": local_corrected,
            **result,
        }
    except Exception as exc:
        professional_loggers["errors"].warning("AI sign correction fallback: %s", type(exc).__name__)
        return {
            "original": data.text,
            "corrected": local_corrected,
            "local_corrected": local_corrected,
            "provider": "offline",
            "model": "local-rules",
            "fallback_error": "El proveedor no está disponible; se utilizó el modo local.",
        }


@app.post("/api/ai/sign-buffer")
@limiter.limit("180/minute")
async def ai_sign_buffer(request: Request, data: SignBufferData, _: str = Depends(require_operator_token)):
    state = sign_context_manager.add_detection(data.session_id, data.text, data.confidence)
    should_flush = sign_context_manager.should_flush(data.session_id)
    if not should_flush:
        return {**state, "ready": False}

    phrase = sign_context_manager.flush(data.session_id)
    result = await ai_router.generate(
        user_text=phrase,
        profile="sign_correction",
        provider="auto",
        session_id=data.session_id,
        use_cache=True,
        allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
    )
    return {"ready": True, "phrase": phrase, "corrected": result["text"], **result}


@app.websocket("/api/ws/ai")
async def websocket_ai(websocket: WebSocket):
    token, selected_subprotocol = get_websocket_token(websocket)
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008, reason="Token de operador invalido o expirado.")
        return

    await ws_manager.connect("ai", websocket, selected_subprotocol)
    professional_loggers["websockets"].info("AI websocket connected operator=%s", operator)
    try:
        while True:
            payload = await websocket.receive_json()
            if not isinstance(payload, dict):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue
            event = payload.get("event", "chat")
            session_id = payload.get("session_id", "default")
            provider = payload.get("provider", "auto")
            if (
                not isinstance(session_id, str)
                or not session_id
                or len(session_id) > 100
                or provider not in {"auto", "offline", "gemini", "groq", "openrouter"}
            ):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue

            if event == "sign":
                sign_text = payload.get("text", "")
                confidence = payload.get("confidence", 0)
                if (
                    not isinstance(sign_text, str)
                    or not sign_text
                    or len(sign_text) > 500
                    or not isinstance(confidence, (int, float))
                    or not np.isfinite(confidence)
                    or not 0 <= confidence <= 1
                ):
                    await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                    continue
                state = sign_context_manager.add_detection(
                    session_id,
                    sign_text,
                    float(confidence),
                )
                await websocket.send_json({"event": "buffer", **state})
                continue

            profile = "sign_correction" if event == "sign_phrase" else payload.get("profile", "chat")
            message = payload.get("message") or payload.get("text") or ""
            context = payload.get("context", "")
            model = payload.get("model")
            if (
                event not in {"chat", "sign_phrase"}
                or not isinstance(message, str)
                or not message.strip()
                or len(message) > 4000
                or not isinstance(context, str)
                or len(context) > 8000
                or (model is not None and (not isinstance(model, str) or len(model) > 120))
            ):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue
            result = await ai_router.generate(
                user_text=message,
                profile=profile,
                provider=provider,
                model=model,
                session_id=session_id,
                context=context,
                use_cache=bool(payload.get("use_cache", True)),
                allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
            )
            if payload.get("stream"):
                await websocket.send_json({"event": "start"})
                for token in result.get("text", "").split(" "):
                    if token:
                        await websocket.send_json({"event": "token", "token": f"{token} "})
                await websocket.send_json({"event": "done", **result})
            else:
                await websocket.send_json({"event": "ai_response", **result})
    except WebSocketDisconnect:
        pass
    except Exception:
        professional_loggers["websockets"].exception("AI websocket failed")
        await websocket.close(code=1011, reason="Error interno del asistente.")
    finally:
        ws_manager.disconnect("ai", websocket)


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
