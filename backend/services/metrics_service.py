import os
import platform
import time
from pathlib import Path
from typing import Any

try:
    import psutil
except Exception:  # pragma: no cover - optional runtime dependency.
    psutil = None


class MetricsService:
    def __init__(self, base_dir: Path, log_dir: Path, model_status_provider, activity_provider, ai_status_provider):
        self.base_dir = Path(base_dir)
        self.log_dir = Path(log_dir)
        self.model_status_provider = model_status_provider
        self.activity_provider = activity_provider
        self.ai_status_provider = ai_status_provider
        self.started_at = time.time()

    def snapshot(self) -> dict[str, Any]:
        process = psutil.Process(os.getpid()) if psutil else None
        memory = psutil.virtual_memory() if psutil else None
        cpu_percent = psutil.cpu_percent(interval=None) if psutil else None
        process_memory_mb = round(process.memory_info().rss / (1024 * 1024), 2) if process else None

        activity = self.activity_provider()
        model_status = self.model_status_provider()
        ai_status = self.ai_status_provider()

        return {
            "timestamp": time.time(),
            "uptime_seconds": round(time.time() - self.started_at, 1),
            "system": {
                "platform": platform.platform(),
                "python": platform.python_version(),
                "cpu_percent": cpu_percent,
                "ram_percent": memory.percent if memory else None,
                "ram_available_mb": round(memory.available / (1024 * 1024), 2) if memory else None,
                "process_memory_mb": process_memory_mb,
            },
            "model": {
                "ready": model_status.get("ready"),
                "expected_features": model_status.get("expected_features"),
                "dataset_samples": model_status.get("dataset_samples"),
                "dataset_classes": model_status.get("dataset_classes"),
            },
            "activity": {
                "total_predictions": activity.get("total_predictions", 0),
                "accepted_predictions": activity.get("accepted_predictions", 0),
                "average_latency_ms": activity.get("average_latency_ms", 0),
                "average_probability": activity.get("average_probability", 0),
            },
            "ai": ai_status,
        }

