import os
import pickle
import json
import base64
import hashlib
import hmac
import logging
import shutil
import sys
from datetime import datetime, timedelta
from pathlib import Path
from time import perf_counter
from urllib.parse import parse_qs

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split

try:
    from jose import JWTError, jwt
    from passlib.context import CryptContext
except Exception:  # pragma: no cover - server startup will report missing deps in production.
    JWTError = Exception
    jwt = None
    CryptContext = None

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
from backend.api.routes.system_routes import router as system_router
from backend.api.routes.v2_router import router as v2_router
from backend.config.settings import load_settings
from backend.database.sqlite_store import SQLiteStore
from backend.realtime.connection_manager import ConnectionManager
from backend.services.ai_service import AIService
from backend.services.metrics_service import MetricsService
from backend.services.settings_service import SettingsService
from backend.utils.logging_config import configure_professional_logging
from model_manager import ModelManager
from predictor import SignPredictor


app = FastAPI(title="SignBridge AI API", version="2.1")

SOURCE_DIR = Path(__file__).resolve().parent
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
LOG_DIR = Path(os.getenv("SIGNBRIDGE_LOG_DIR", BASE_DIR / "logs")).expanduser().resolve()
BASE_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR.mkdir(parents=True, exist_ok=True)
settings = load_settings(BASE_DIR, LOG_DIR)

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

    for candidate in (BUNDLE_DIR / name, EXECUTABLE_DIR / name, SOURCE_DIR / name):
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

    for candidate in (BUNDLE_DIR / name, EXECUTABLE_DIR / name, SOURCE_DIR / name):
        try:
            if candidate.exists() and candidate.is_dir() and candidate.resolve() != destination.resolve():
                shutil.copytree(candidate, destination)
                logger.info("Seeded runtime directory %s from %s", destination, candidate)
                return
        except Exception as exc:
            logger.warning("Could not seed directory %s from %s: %s", name, candidate, exc)


for runtime_file in ("datos_senas.csv", "modelo.pkl", "modelo.keras", "scaler.pkl", "model_info.json"):
    seed_runtime_file(runtime_file)
seed_runtime_tree("assets")

logger.info(
    "Starting SignBridge backend. frozen=%s source_dir=%s bundle_dir=%s executable_dir=%s data_dir=%s log_dir=%s",
    IS_FROZEN,
    SOURCE_DIR,
    BUNDLE_DIR,
    EXECUTABLE_DIR,
    BASE_DIR,
    LOG_DIR,
)

DATA_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_DATA_FILE", "datos_senas.csv")
MODEL_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_MODEL_FILE", "modelo.pkl")
TENSORFLOW_MODEL_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_TENSORFLOW_MODEL_FILE", "modelo.keras")
SCALER_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_SCALER_FILE", "scaler.pkl")
MODEL_INFO_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_MODEL_INFO_FILE", "model_info.json")
PREDICTION_LOG_FILE = BASE_DIR / os.getenv("SIGNBRIDGE_PREDICTION_LOG_FILE", "logs/predictions.csv")
ALLOWED_LANDMARK_LENGTHS = {63, 126}
SECRET_KEY = os.getenv("JWT_SECRET_KEY", "cambia-esto-en-produccion-signbridge")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto") if CryptContext else None
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token", auto_error=False)

OPERATORS = {
    "admin": "signbridge2026",
    "OP-9482": "pin1234",
}
OPERATOR_HASHES = {
    username: pwd_context.hash(password) if pwd_context else password
    for username, password in OPERATORS.items()
}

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

predictor = SignPredictor(MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE, TENSORFLOW_MODEL_FILE)
nlp_engine = AINaturalLanguage()
model_manager = ModelManager(str(DATA_FILE), str(MODEL_FILE), str(SCALER_FILE), str(TENSORFLOW_MODEL_FILE))
model_manager.metadata_file = str(MODEL_INFO_FILE)
model_manager.history_dir = str(BASE_DIR / "models_history")
sqlite_store = SQLiteStore(BASE_DIR / "signbridge.sqlite3")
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


def verify_password(plain_password: str, stored_password: str) -> bool:
    if pwd_context:
        return pwd_context.verify(plain_password, stored_password)
    return plain_password == stored_password


def authenticate_operator(username: str, password: str) -> str | None:
    stored_password = OPERATOR_HASHES.get(username)
    if not stored_password or not verify_password(password, stored_password):
        return None
    return username


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _create_hs256_token(payload: dict) -> str:
    header = {"alg": ALGORITHM, "typ": "JWT"}
    signing_input = ".".join(
        [
            _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8")),
            _b64url_encode(json.dumps(payload, separators=(",", ":"), default=str).encode("utf-8")),
        ]
    )
    signature = hmac.new(SECRET_KEY.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url_encode(signature)}"


def _decode_hs256_token(token: str) -> dict:
    header_segment, payload_segment, signature_segment = token.split(".")
    signing_input = f"{header_segment}.{payload_segment}"
    expected_signature = hmac.new(SECRET_KEY.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url_encode(expected_signature), signature_segment):
        raise ValueError("Firma JWT invalida")

    payload = json.loads(_b64url_decode(payload_segment))
    exp = payload.get("exp")
    if exp is not None and datetime.utcnow().timestamp() > float(exp):
        raise ValueError("JWT expirado")
    return payload


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire.timestamp()})
    if jwt is None:
        return _create_hs256_token(to_encode)
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def decode_operator_token(token: str | None) -> str | None:
    if not token or jwt is None:
        if not token:
            return None
        try:
            payload = _decode_hs256_token(token)
            username = payload.get("sub")
            return username if username in OPERATORS else None
        except Exception:
            return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        return username if username in OPERATORS else None
    except JWTError:
        return None


def require_operator_token(
    authorization: str | None = Header(default=None),
    x_signbridge_token: str | None = Header(default=None),
    bearer_token: str | None = Depends(oauth2_scheme),
) -> str:
    token = bearer_token
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    operator = decode_operator_token(token)
    if operator:
        return operator

    expected_token = os.getenv("SIGNBRIDGE_OPERATOR_TOKEN", "").strip()
    if expected_token and x_signbridge_token == expected_token:
        return "legacy-token"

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
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LandmarksData(BaseModel):
    landmarks: list[float]


class CaptureData(BaseModel):
    label: str
    landmarks: list[float]


class TextData(BaseModel):
    text: str


class AIChatData(BaseModel):
    message: str
    provider: str = "auto"
    model: str | None = None
    session_id: str = "default"
    profile: str = "chat"
    context: str = ""
    use_cache: bool = True


class AISignPhraseData(BaseModel):
    text: str
    provider: str = "auto"
    model: str | None = None
    session_id: str = "default"
    context: str = ""
    use_cache: bool = True


class SignBufferData(BaseModel):
    text: str
    confidence: float = 0.0
    session_id: str = "default"


@app.post("/auth/token")
@app.post("/api/auth/token")
async def login_for_access_token(request: Request):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        payload = await request.json()
    else:
        raw_body = (await request.body()).decode("utf-8")
        parsed = parse_qs(raw_body)
        payload = {key: values[0] for key, values in parsed.items()}

    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", "")).strip()
    operator = authenticate_operator(username, password)
    if not operator:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas")

    access_token = create_access_token(
        data={"sub": operator},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "operator": operator,
        "expires_in_minutes": ACCESS_TOKEN_EXPIRE_MINUTES,
    }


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
    except Exception as exc:
        return {
            "dataset_exists": True,
            "dataset_samples": 0,
            "dataset_classes": 0,
            "dataset_labels": [],
            "dataset_label_distribution": {},
            "dataset_min_samples_per_class": 0,
            "dataset_max_samples_per_class": 0,
            "dataset_balance_ratio": 0,
            "dataset_error": str(exc),
        }


def read_model_info() -> dict:
    if not MODEL_INFO_FILE.exists():
        return derive_model_metrics()

    try:
        with open(MODEL_INFO_FILE, "r", encoding="utf-8") as f:
            return normalize_model_info(json.load(f))
    except Exception as exc:
        return {"metrics_error": str(exc)}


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

    return {
        **info,
        "trained_at": info.get("trained_at") or info.get("fecha_entrenamiento"),
        "training_seconds": info.get("training_seconds") or info.get("tiempo_entrenamiento_segundos"),
        "accuracy": accuracy,
        "accuracy_percent": accuracy_percent if accuracy_percent is not None else (round(accuracy * 100, 2) if accuracy is not None else None),
        "samples": info.get("samples") or info.get("muestras_originales"),
        "processed_samples": info.get("processed_samples") or info.get("muestras_procesadas_totales"),
        "classes": classes,
        "class_counts": class_counts,
        "classification_report": info.get("classification_report") or info.get("metricas_detalladas_por_sena") or {},
        "important_landmarks": info.get("important_landmarks") or info.get("xai_puntos_clave_importantes") or {},
        "model_state": info.get("model_state") or info.get("estado_modelo"),
    }


def derive_model_metrics() -> dict:
    if not DATA_FILE.exists() or not predictor.is_ready():
        return {}

    try:
        df = pd.read_csv(DATA_FILE)
        if "clase" not in df.columns or df.empty:
            return {}

        X = df.drop("clase", axis=1).values
        y = df["clase"].astype(str).values
        if predictor.expected_features and X.shape[1] != predictor.expected_features:
            return {}

        predictions = predictor.predict_labels(X)
        accuracy = float(accuracy_score(y, predictions))
        labels_sorted = sorted(pd.Series(y).unique().tolist())
        active_model_file = predictor.active_model_file or MODEL_FILE
        return {
            "trained_at": datetime.fromtimestamp(active_model_file.stat().st_mtime).isoformat()
            if active_model_file.exists()
            else None,
            "model_backend": predictor.model_backend,
            "model_type": "TensorFlowKeras" if predictor.model_backend == "tensorflow" else type(predictor.model).__name__,
            "features": int(X.shape[1]),
            "samples": int(len(y)),
            "classes": labels_sorted,
            "class_counts": pd.Series(y).value_counts().to_dict(),
            "accuracy": round(accuracy, 4),
            "test_samples": 0,
            "train_samples": int(len(y)),
            "classification_report": classification_report(y, predictions, output_dict=True, zero_division=0),
            "confusion_matrix": {
                "labels": labels_sorted,
                "matrix": confusion_matrix(y, predictions, labels=labels_sorted).tolist(),
            },
            "note": "Metrica derivada sobre el dataset completo porque aun no existe model_info.json.",
        }
    except Exception as exc:
        return {"metrics_error": str(exc)}


def write_model_info(info: dict) -> None:
    with open(MODEL_INFO_FILE, "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2, ensure_ascii=False)


def append_prediction_log(prediction: str | None, probability: float, features_count: int, inference_ms: float) -> None:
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
    except Exception as exc:
        return {"activity_error": str(exc)}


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
        "status": "Online",
        "message": "SignBridge AI Server Running",
        "version": app.version,
        "model_ready": predictor.is_ready(),
        "desktop": os.getenv("SIGNBRIDGE_DESKTOP", "false").lower() == "true",
        "data_dir": str(BASE_DIR),
        "log_dir": str(LOG_DIR),
    }


@app.get("/api/model/status")
def model_status():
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
def model_metrics():
    info = read_model_info()
    summary = get_dataset_summary()
    return {
        "available": bool(info),
        "model_info": info,
        "dataset": summary,
        "activity": get_activity_summary(),
    }


@app.get("/api/activity/summary")
def activity_summary():
    return get_activity_summary()


@app.get("/stats/session")
@app.get("/api/stats/session")
def get_session_stats():
    if not PREDICTION_LOG_FILE.exists():
        return {
            "total_predictions": 0,
            "signs_detected": {},
            "accuracy_avg": 0,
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
        return {
            "total_predictions": int(len(df)),
            "signs_detected": signs_detected,
            "accuracy_avg": round(float(pd.to_numeric(confidence_series, errors="coerce").mean()) * 100, 1)
            if conf_col in df.columns and len(df)
            else 0,
            "top_sign": next(iter(signs_detected.keys()), "N/A"),
            "session_start": session_start,
            "session_duration_min": session_duration,
            "recent_predictions": df.tail(20).fillna("").to_dict(orient="records"),
            "confidence_timeline": confidence_timeline,
        }
    except Exception as exc:
        return {"error": str(exc)}


@app.get("/stats/model")
@app.get("/api/stats/model")
def get_model_stats():
    info = read_model_info()
    if not info:
        return {"error": "modelo no entrenado", "available": False}
    return {"available": True, **info}


@app.get("/api/dictionary")
def dictionary():
    return {
        "items": get_dictionary_items(),
        "dataset": {
            **get_dataset_summary(),
            "dataset_features": get_dataset_feature_count(),
        },
    }


@app.get("/dictionary/labels")
@app.get("/api/dictionary/labels")
def dictionary_labels():
    summary = get_dataset_summary()
    distribution = summary.get("dataset_label_distribution") or {}
    return {"labels": sorted(distribution.keys())}


@app.post("/predict")
@app.post("/api/predict")
@limiter.limit("300/minute")
def predict_sign(request: Request, data: LandmarksData):
    validate_landmarks(data.landmarks)

    if not predictor.is_ready():
        return {"prediction": "Sin modelo", "probability": 0.0}

    try:
        start = perf_counter()
        prediction, probability = predictor.predict(data.landmarks)
        inference_ms = (perf_counter() - start) * 1000
        append_prediction_log(prediction, probability, len(data.landmarks), inference_ms)
        return {"prediction": prediction, "probability": probability, "inference_ms": round(inference_ms, 2)}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error en prediccion: {exc}")


@app.websocket("/ws/predict")
@app.websocket("/api/ws/predict")
async def websocket_predict(websocket: WebSocket):
    await websocket.accept()
    logger.info("Prediction WebSocket connected: %s", websocket.client)
    try:
        while True:
            data = await websocket.receive_json()
            landmarks = data.get("landmarks", [])
            if len(landmarks) not in ALLOWED_LANDMARK_LENGTHS:
                logger.warning("Prediction WebSocket rejected invalid landmarks length=%s", len(landmarks))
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
    except Exception as exc:
        logger.exception("Prediction WebSocket failed.")
        await websocket.close(code=1011, reason=f"Error de prediccion: {exc}")


@app.post("/capture")
@app.post("/api/capture")
@limiter.limit("60/minute")
def capture_sign(request: Request, data: CaptureData, _: str = Depends(require_operator_token)):
    validate_landmarks(data.landmarks)

    label = data.label.strip().upper()
    if not label:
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

        if not DATA_FILE.exists():
            headers = ["clase"] + [f"p{i}" for i in range(len(data.landmarks))]
            df.to_csv(DATA_FILE, index=False, header=headers)
        else:
            df.to_csv(DATA_FILE, mode="a", index=False, header=False)

        return {"status": "success", "message": f"Muestra guardada para {label}"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al guardar: {exc}")


@app.post("/train")
@app.post("/api/train")
def train_model(algorithm: str = "random_forest"):
    try:
        logger.info("Training requested. algorithm=%s", algorithm)
        ok, message = model_manager.train_model(algorithm=algorithm)
        if not ok:
            logger.warning("Training rejected. algorithm=%s message=%s", algorithm, message)
            raise HTTPException(status_code=400, detail=message)

        predictor.reload()
        model_info = read_model_info()
        logger.info(
            "Training completed. algorithm=%s backend=%s features=%s",
            algorithm,
            predictor.model_backend,
            predictor.expected_features,
        )
        return {
            "status": "success",
            "message": message,
            "expected_features": predictor.expected_features,
            "metrics": model_info,
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Training failed unexpectedly. algorithm=%s", algorithm)
        raise HTTPException(status_code=500, detail=f"Error en entrenamiento: {exc}")

    if not DATA_FILE.exists():
        raise HTTPException(status_code=400, detail="No hay datos para entrenar. Captura señas primero.")

    try:
        df = pd.read_csv(DATA_FILE)

        if "clase" not in df.columns:
            raise HTTPException(status_code=422, detail="El dataset debe tener una columna 'clase'.")

        if len(df["clase"].unique()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Se necesitan al menos 2 señas diferentes para entrenar.",
            )

        X = df.drop("clase", axis=1).values
        y = df["clase"].values

        if X.shape[1] not in ALLOWED_LANDMARK_LENGTHS:
            raise HTTPException(
                status_code=422,
                detail=f"El dataset tiene {X.shape[1]} features; se esperaban 63 o 126.",
            )

        model = RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)

        class_counts = pd.Series(y).value_counts()
        can_split = len(y) >= 10 and len(class_counts) >= 2 and class_counts.min() >= 2

        if can_split:
            X_train, X_test, y_train, y_test = train_test_split(
                X,
                y,
                test_size=0.2,
                random_state=42,
                stratify=y,
            )
            model.fit(X_train, y_train)
            y_pred = model.predict(X_test)
            accuracy = float(accuracy_score(y_test, y_pred))
            report = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
            labels_sorted = sorted(pd.Series(y).astype(str).unique().tolist())
            matrix = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()
            evaluation = {
                "accuracy": round(accuracy, 4),
                "test_samples": int(len(y_test)),
                "train_samples": int(len(y_train)),
                "classification_report": report,
                "confusion_matrix": {
                    "labels": labels_sorted,
                    "matrix": matrix,
                },
            }
        else:
            model.fit(X, y)
            evaluation = {
                "accuracy": None,
                "test_samples": 0,
                "train_samples": int(len(y)),
                "classification_report": {},
                "confusion_matrix": {"labels": [], "matrix": []},
                "note": "No hay suficientes muestras por clase para una evaluacion estratificada.",
            }

        with open(MODEL_FILE, "wb") as f:
            pickle.dump(model, f)

        predictor.reload()

        model_info = {
            "trained_at": datetime.now().isoformat(timespec="seconds"),
            "model_type": "RandomForestClassifier",
            "features": int(X.shape[1]),
            "samples": int(len(y)),
            "classes": sorted(pd.Series(y).astype(str).unique().tolist()),
            "class_counts": pd.Series(y).astype(str).value_counts().to_dict(),
            **evaluation,
        }
        write_model_info(model_info)

        return {
            "status": "success",
            "message": f"Modelo entrenado con {len(y)} muestras y {len(np.unique(y))} clases.",
            "expected_features": predictor.expected_features,
            "metrics": model_info,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error en entrenamiento: {exc}")


@app.delete("/reset")
@app.delete("/api/reset")
def reset_data():
    try:
        for file_path in (DATA_FILE, MODEL_FILE, TENSORFLOW_MODEL_FILE, SCALER_FILE):
            if file_path.exists():
                file_path.unlink()
        for file_path in (MODEL_INFO_FILE, PREDICTION_LOG_FILE):
            if file_path.exists():
                file_path.unlink()

        predictor.reload()
        return {"status": "success", "message": "Base de datos y modelos borrados correctamente."}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al borrar archivos: {exc}")


@app.post("/nlp/correct")
@app.post("/api/nlp/correct")
def correct_grammar(data: TextData):
    original = data.text.strip().upper()
    return {
        "original": data.text,
        "corrected": nlp_engine.correct_grammar(original),
        "smart_reply": nlp_engine.get_smart_reply(original),
    }

    corrected = original
    smart_reply = ""

    corrections = {
        "YO HOSPITAL NECESITAR": "Necesito ir al hospital urgentemente.",
        "COMO ESTAS": "¿Cómo estás el día de hoy?",
        "QUE TAL": "¿Qué tal? ¿En qué te puedo ayudar?",
        "YO DOCTOR QUERER": "Quisiera ver a un doctor, por favor.",
        "YO DOLOR CABEZA": "Tengo mucho dolor de cabeza.",
        "GRACIAS": "¡Muchas gracias!",
        "HOLA": "¡Hola! Bienvenido.",
    }

    replies = {
        "HOLA": "¿En qué podemos ayudarte hoy?",
        "YO HOSPITAL NECESITAR": "Enseguida llamamos a emergencias o a un médico. Por favor, tome asiento.",
        "YO DOLOR CABEZA": "¿Quiere que le consiga un analgésico mientras espera al doctor?",
    }

    for key, value in corrections.items():
        if key in original:
            corrected = original.replace(key, value)
            break

    for key, value in replies.items():
        if key in original:
            smart_reply = value
            break

    return {
        "original": data.text,
        "corrected": corrected,
        "smart_reply": smart_reply,
    }


@app.get("/api/ai/status")
def ai_status(_: str = Depends(require_operator_token)):
    return {
        "status": "ready",
        **ai_router.status(),
        "memory": {"database": str(BASE_DIR / "signbridge.sqlite3")},
    }


@app.post("/api/ai/chat")
@limiter.limit("60/minute")
async def ai_chat(request: Request, data: AIChatData, _: str = Depends(require_operator_token)):
    try:
        result = await ai_service.chat(data)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        professional_loggers["errors"].exception("AI chat failed")
        raise HTTPException(status_code=500, detail=f"Error IA: {exc}")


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
        )
        return {
            "original": data.text,
            "corrected": result["text"],
            "local_corrected": local_corrected,
            **result,
        }
    except Exception as exc:
        professional_loggers["errors"].warning("AI sign correction fallback: %s", exc)
        return {
            "original": data.text,
            "corrected": local_corrected,
            "local_corrected": local_corrected,
            "provider": "offline",
            "model": "local-rules",
            "fallback_error": str(exc),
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
    )
    return {"ready": True, "phrase": phrase, "corrected": result["text"], **result}


@app.websocket("/api/ws/ai")
async def websocket_ai(websocket: WebSocket):
    token = websocket.query_params.get("token")
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008, reason="Token de operador invalido o expirado.")
        return

    await ws_manager.connect("ai", websocket)
    professional_loggers["websockets"].info("AI websocket connected operator=%s", operator)
    try:
        while True:
            payload = await websocket.receive_json()
            event = payload.get("event", "chat")
            session_id = payload.get("session_id", "default")

            if event == "sign":
                state = sign_context_manager.add_detection(
                    session_id,
                    str(payload.get("text", "")),
                    float(payload.get("confidence", 0) or 0),
                )
                await websocket.send_json({"event": "buffer", **state})
                continue

            profile = "sign_correction" if event == "sign_phrase" else payload.get("profile", "chat")
            result = await ai_router.generate(
                user_text=str(payload.get("message") or payload.get("text") or ""),
                profile=profile,
                provider=str(payload.get("provider", "auto")),
                model=payload.get("model"),
                session_id=session_id,
                context=str(payload.get("context", "")),
                use_cache=bool(payload.get("use_cache", True)),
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
    except Exception as exc:
        professional_loggers["websockets"].exception("AI websocket failed")
        await websocket.close(code=1011, reason=f"Error IA: {exc}")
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
app.state.settings_service = settings_service
app.state.metrics_service = metrics_service
app.state.decode_operator_token = decode_operator_token
app.state.authenticate_operator = authenticate_operator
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

    default_host = "127.0.0.1" if IS_FROZEN else "0.0.0.0"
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
