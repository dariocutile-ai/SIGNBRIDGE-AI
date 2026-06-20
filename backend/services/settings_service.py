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
    "tts_rate": 1,
    "voice_enabled": True,
    "ai_provider": "auto",
    "ai_model": "",
    "offline_mode": False,
    "idle_timeout": 60000,
    "auto_send_buffer": True,
    "show_landmarks": True,
    "show_fps": False,
    "log_predictions": True,
}


class SettingsService:
    def __init__(self, store: SQLiteStore):
        self.store = store

    def get_app_settings(self) -> dict[str, Any]:
        saved = self.store.get_setting("app_settings", {})
        if not isinstance(saved, dict):
            saved = {}
        return {**DEFAULT_APP_SETTINGS, **saved}

    def update_app_settings(self, updates: dict[str, Any]) -> dict[str, Any]:
        allowed = set(DEFAULT_APP_SETTINGS)
        current = self.get_app_settings()
        sanitized = {key: value for key, value in updates.items() if key in allowed}
        next_settings = {**current, **sanitized}
        self.store.set_setting("app_settings", next_settings)
        return next_settings

