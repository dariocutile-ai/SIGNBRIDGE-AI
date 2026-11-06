import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SignBridgeSettings:
    host: str
    port: int
    log_level: str
    data_dir: Path
    log_dir: Path
    ai_cache_ttl: int
    ai_cache_max_items: int
    metrics_interval_seconds: float
    cors_origins: list[str]


def load_settings(data_dir: Path, log_dir: Path) -> SignBridgeSettings:
    origins = os.getenv(
        "SIGNBRIDGE_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
    )
    return SignBridgeSettings(
        host=os.getenv("SIGNBRIDGE_HOST", "127.0.0.1"),
        port=int(os.getenv("SIGNBRIDGE_PORT", "8080")),
        log_level=os.getenv("SIGNBRIDGE_LOG_LEVEL", "INFO").upper(),
        data_dir=data_dir,
        log_dir=log_dir,
        ai_cache_ttl=int(os.getenv("SIGNBRIDGE_AI_CACHE_TTL", "900")),
        ai_cache_max_items=int(os.getenv("SIGNBRIDGE_AI_CACHE_MAX_ITEMS", "256")),
        metrics_interval_seconds=float(os.getenv("SIGNBRIDGE_METRICS_INTERVAL_SECONDS", "2")),
        cors_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    )

