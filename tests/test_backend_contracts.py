import asyncio
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from backend.ai.ai_cache import AICache
from backend.ai.ai_router import AIRouter
from backend.ai.memory_manager import MemoryManager
from backend.ai.prompt_manager import PromptManager
from backend.database.sqlite_store import SQLiteStore
from backend.services.metrics_service import MetricsService
from backend.services.settings_service import SettingsService


class BackendContractTests(unittest.TestCase):
    def test_settings_are_persisted_and_sanitized(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            store = SQLiteStore(Path(tmp) / "signbridge.sqlite3")
            service = SettingsService(store)

            saved = service.update_app_settings({
                "ai_provider": "groq",
                "offline_mode": True,
                "allow_external_ai": True,
                "unknown_setting": "ignored",
            })

            self.assertEqual(saved["ai_provider"], "groq")
            self.assertTrue(saved["offline_mode"])
            self.assertTrue(saved["allow_external_ai"])
            self.assertNotIn("unknown_setting", saved)
            self.assertEqual(service.get_app_settings()["ai_provider"], "groq")

            accessibility_settings = service.update_app_settings({
                "font_size": "xl",
                "idle_timeout": 0,
                "confidence_threshold": 150,
                "tts_rate": float("nan"),
            })
            self.assertEqual(accessibility_settings["font_size"], "xl")
            self.assertEqual(accessibility_settings["idle_timeout"], 0)
            self.assertEqual(accessibility_settings["confidence_threshold"], 100)
            self.assertEqual(accessibility_settings["tts_rate"], 1.0)

    def test_ai_router_offline_fallback_contract(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            router = AIRouter(
                prompt_manager=PromptManager(),
                memory_manager=MemoryManager(Path(tmp) / "memory.sqlite3"),
                cache=AICache(ttl_seconds=60),
            )

            result = asyncio.run(router.generate(
                "YO HOSPITAL NECESITAR",
                profile="sign_correction",
                provider="offline",
                session_id="test",
            ))

            self.assertEqual(result["provider"], "offline")
            self.assertEqual(result["model"], "local-rules")
            self.assertIn("hospital", result["text"].lower())

    def test_external_ai_requires_backend_configuration_and_explicit_consent(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict("os.environ", {"SIGNBRIDGE_ALLOW_EXTERNAL_AI": "true"}):
            router = AIRouter(
                prompt_manager=PromptManager(),
                memory_manager=MemoryManager(Path(tmp) / "memory.sqlite3"),
                cache=AICache(ttl_seconds=60),
            )

            self.assertTrue(router.external_ai_enabled)
            self.assertEqual(router._provider_order("auto"), [])
            self.assertEqual(router._provider_order("auto", allow_external=True), router.default_order)

    def test_metrics_snapshot_shape(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            metrics = MetricsService(
                Path(tmp),
                Path(tmp) / "logs",
                model_status_provider=lambda: {
                    "ready": True,
                    "expected_features": 126,
                    "dataset_samples": 10,
                    "dataset_classes": 2,
                },
                activity_provider=lambda: {
                    "total_predictions": 4,
                    "accepted_predictions": 3,
                    "average_latency_ms": 12.5,
                    "average_probability": 0.9,
                },
                ai_status_provider=lambda: {"providers": {"gemini": {"configured": False}}},
            )

            snapshot = metrics.snapshot()

            self.assertIn("system", snapshot)
            self.assertEqual(snapshot["model"]["dataset_classes"], 2)
            self.assertEqual(snapshot["activity"]["total_predictions"], 4)
            self.assertIn("providers", snapshot["ai"])


if __name__ == "__main__":
    unittest.main()
