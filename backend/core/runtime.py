"""Estado de ejecución compartido del backend.

Configuración, rutas de datos, servicios singleton, autenticación JWT y utilidades de dominio.
Se importa una sola vez; los routers y api_server.py leen de aquí en lugar de definirlo
cada uno por su cuenta.
"""
import hashlib
import json
import logging
import os
import shutil
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, Header, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from jwt.exceptions import PyJWTError as JWTError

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
from backend.ai.sequence_model import SignSequenceModel
from backend.api.schemas import HolisticSequenceFrame
from backend.config.settings import load_settings
from backend.database.sqlite_store import SQLiteStore
from backend.realtime.connection_manager import ConnectionManager
from backend.security.auth import load_jwt_secret, load_operator_hashes
from backend.services.ai_service import AIService
from backend.services.settings_service import SettingsService
from backend.utils.logging_config import configure_professional_logging
from model_manager import ModelManager
from predictor import SignPredictor

API_VERSION = "2.1"


# En modo empaquetado (PyInstaller) el código vive en _MEIPASS; en desarrollo, dos niveles sobre este archivo.
SOURCE_DIR = (
    Path(getattr(sys, "_MEIPASS", "")).resolve()
    if getattr(sys, "frozen", False)
    else Path(__file__).resolve().parents[2]
)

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
    now = datetime.now(UTC)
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
        now = datetime.now(UTC).timestamp()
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

from backend.security.roles import load_operator_roles, role_allows  # noqa: E402
from backend.services.onnx_export import BrowserModelInfo, export_model_to_onnx, read_browser_model_info  # noqa: E402
from backend.services.training_jobs import TrainingJobManager  # noqa: E402

OPERATOR_ROLES = load_operator_roles(os.getenv("SIGNBRIDGE_OPERATOR_ROLES"), OPERATOR_HASHES.keys())


def get_operator_role(username: str) -> str:
    """Rol efectivo del operador; sin entrada explícita se aplica el mínimo operativo."""
    return OPERATOR_ROLES.get(username, "operator")


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def audit(request: Request, actor: str, action: str, outcome: str = "ok", *, target: str | None = None, **detail) -> None:
    """Registra una acción sensible en la bitácora de auditoría. Nunca interrumpe la petición."""
    try:
        sqlite_store.record_audit(
            actor,
            action,
            outcome,
            role=OPERATOR_ROLES.get(actor),
            target=target,
            ip=client_ip(request),
            detail=detail or None,
        )
    except Exception as exc:  # la auditoría no debe tumbar la operación principal
        logger.warning("No se pudo registrar la auditoría (%s): %s", action, exc)


def require_role(minimum: str):
    """Dependencia de FastAPI: exige un rol mínimo (viewer < operator < admin)."""

    def dependency(request: Request, operator: str = Depends(require_operator_token)) -> str:
        if not role_allows(get_operator_role(operator), minimum):
            audit(request, operator, "access_denied", "denied", target=f"{request.method} {request.url.path}", required_role=minimum)
            raise HTTPException(status_code=403, detail="Tu rol no permite esta acción.")
        return operator

    return dependency


BROWSER_MODEL_DIR = BASE_DIR / "browser_model"


def _file_sha256(*paths: Path) -> str:
    digest = hashlib.sha256()
    for path in paths:
        if path.is_file():
            digest.update(path.read_bytes())
    return digest.hexdigest()


def refresh_browser_model() -> BrowserModelInfo | None:
    """Exporta el modelo activo a ONNX si no existe o quedó desactualizado. Nunca lanza: devuelve None si no se puede."""
    try:
        if not predictor.is_ready() or predictor.model_backend != "sklearn" or not predictor.expected_features:
            return None
        source = _file_sha256(MODEL_FILE, SCALER_FILE)
        current = read_browser_model_info(BROWSER_MODEL_DIR)
        if current and current.source_sha256 == source:
            return current
        algorithm = str(read_model_info().get("algorithm") or "unknown")
        return export_model_to_onnx(
            predictor.model, predictor.scaler, int(predictor.expected_features), BROWSER_MODEL_DIR,
            source_sha256=source, algorithm=algorithm,
        )
    except Exception as exc:  # exportar es opcional: el reconocimiento por servidor sigue funcionando
        logger.warning("No se pudo exportar el modelo al navegador: %s", exc)
        return None


def _after_training_success() -> dict:
    """Recarga el modelo y devuelve solo el resumen de métricas (no la matriz de confusión completa)."""
    predictor.reload()
    refresh_browser_model()
    info = read_model_info()
    keys = ("processed_samples", "classes", "accuracy_percent", "evaluation_status", "evaluation_method")
    return {key: info.get(key) for key in keys}


training_jobs = TrainingJobManager(
    train=lambda algorithm: model_manager.train_model(algorithm=algorithm),
    after_success=_after_training_success,
    record_run=sqlite_store.record_training_run,
    logger=logger,
)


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
    if any(right <= left for left, right in zip(timestamps, timestamps[1:], strict=False)):
        raise HTTPException(status_code=422, detail="Los tiempos de los fotogramas no son válidos.")
    if any((right - left) > 600 for left, right in zip(timestamps, timestamps[1:], strict=False)):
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
        with open(MODEL_INFO_FILE, encoding="utf-8") as f:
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
