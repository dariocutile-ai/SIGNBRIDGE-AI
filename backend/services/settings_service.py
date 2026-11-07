import math
from typing import Any

from backend.database.sqlite_store import SQLiteStore

DEFAULT_APP_SETTINGS = {
    "confidence_threshold": 70,
    "predict_interval": 120,
    "hand_mode": 2,
    "stable_window": 3,
    "theme": "general",
    "high_contrast": False,
    "language": "es",
    "font_size": "normal",
    "muted": False,
    "tts_voice": "female",
    "tts_rate": 1.0,
    "voice_enabled": True,
    "ai_provider": "auto",
    "ai_model": "",
    "offline_mode": False,
    "allow_external_ai": False,
    "idle_timeout": 60000,
    "auto_send_buffer": True,
    "show_landmarks": True,
    "show_fps": False,
    "log_predictions": True,
    "local_inference": False,
}


class SettingsService:
    def __init__(self, store: SQLiteStore):
        self.store = store
        self._cache: dict[str, Any] | None = None

    @staticmethod
    def _sanitize(updates: dict[str, Any]) -> dict[str, Any]:
        sanitized = {}
        for key, value in updates.items():
            if key not in DEFAULT_APP_SETTINGS:
                continue
            default = DEFAULT_APP_SETTINGS[key]
            if isinstance(default, bool):
                if type(value) is bool:
                    sanitized[key] = value
            elif isinstance(default, int):
                if type(value) is int:
                    limits = {
                        "confidence_threshold": (0, 100),
                        "predict_interval": (20, 5000),
                        "hand_mode": (1, 2),
                        "stable_window": (1, 12),
                        "idle_timeout": (0, 3600000),
                    }
                    low, high = limits.get(key, (0, 1000000))
                    sanitized[key] = min(high, max(low, value))
            elif isinstance(default, float):
                if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
                    sanitized[key] = min(2.0, max(0.5, float(value)))
            elif isinstance(default, str):
                if not isinstance(value, str) or len(value) > 120:
                    continue
                if key == "ai_provider" and value not in {"auto", "offline", "gemini", "groq", "openrouter"}:
                    continue
                if key == "font_size" and value not in {"small", "normal", "large", "xl"}:
                    continue
                if key == "language" and value not in {"es", "en", "qu"}:
                    continue
                sanitized[key] = value
        return sanitized

    def get_app_settings(self) -> dict[str, Any]:
        if self._cache is not None:
            return dict(self._cache)
        saved = self.store.get_setting("app_settings", {})
        if not isinstance(saved, dict):
            saved = {}
        self._cache = {**DEFAULT_APP_SETTINGS, **self._sanitize(saved)}
        return dict(self._cache)

    def update_app_settings(self, updates: dict[str, Any]) -> dict[str, Any]:
        current = self.get_app_settings()
        sanitized = self._sanitize(updates)
        next_settings = {**current, **sanitized}
        self.store.set_setting("app_settings", next_settings)
        self._cache = next_settings
        return dict(next_settings)

