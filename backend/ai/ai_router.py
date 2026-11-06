import asyncio
import os
import time
from typing import Any

from .ai_cache import AICache
from .gemini_service import GeminiService
from .groq_service import GroqService
from .memory_manager import MemoryManager
from .openrouter_service import OpenRouterService
from .prompt_manager import PromptManager


class AIRouter:
    """Selects AI provider, applies fallback and keeps route handlers small."""

    def __init__(
        self,
        prompt_manager: PromptManager,
        memory_manager: MemoryManager,
        cache: AICache | None = None,
        logger=None,
    ):
        self.prompt_manager = prompt_manager
        self.memory_manager = memory_manager
        self.cache = cache or AICache()
        self.logger = logger
        self.external_ai_enabled = os.getenv("SIGNBRIDGE_ALLOW_EXTERNAL_AI", "false").strip().lower() == "true"
        self.providers = {
            "gemini": GeminiService(),
            "groq": GroqService(),
            "openrouter": OpenRouterService(),
        }
        self.default_order = ["gemini", "groq", "openrouter"]

    def status(self) -> dict[str, Any]:
        return {
            "providers": {
                name: {
                    "configured": service.is_configured(),
                    "default_model": service.model,
                }
                for name, service in self.providers.items()
            },
            "fallback_order": self.default_order,
            "external_ai_enabled": self.external_ai_enabled,
            "cache": self.cache.stats(),
        }

    async def generate(
        self,
        user_text: str,
        profile: str = "chat",
        provider: str = "auto",
        model: str | None = None,
        session_id: str = "default",
        context: str = "",
        use_cache: bool = True,
        allow_external: bool = False,
    ) -> dict[str, Any]:
        clean_text = " ".join(user_text.strip().split())
        if not clean_text:
            raise ValueError("El mensaje no puede estar vacio.")

        prompt_profile = self.prompt_manager.get(profile)
        memory_summary = self.memory_manager.summarize_recent(session_id)
        messages = self.prompt_manager.build_messages(profile, clean_text, context=context, memory_summary=memory_summary)
        cache_key = self.cache.make_key(
            {
                "provider": provider,
                "model": model,
                "profile": profile,
                "text": clean_text,
                "context": context,
                "memory": memory_summary,
                "external_consent": bool(allow_external and self.external_ai_enabled),
            }
        )
        if use_cache:
            cached = self.cache.get(cache_key)
            if cached:
                return {**cached, "cached": True}

        order = self._provider_order(provider, allow_external)
        errors = []
        self.memory_manager.add_message(session_id, "user", clean_text)
        start = time.perf_counter()

        for provider_name in order:
            service = self.providers[provider_name]
            if not service.is_configured():
                errors.append({"provider": provider_name, "error": "no_configurado"})
                continue

            try:
                result = await service.generate(
                    messages,
                    model=model if provider != "auto" else None,
                    temperature=prompt_profile.temperature,
                    max_tokens=prompt_profile.max_tokens,
                )
                elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
                response = {
                    "text": result["text"],
                    "provider": result["provider"],
                    "model": result["model"],
                    "profile": profile,
                    "latency_ms": elapsed_ms,
                    "fallback_errors": errors,
                    "cached": False,
                }
                self.memory_manager.add_message(session_id, "assistant", result["text"], result["provider"], result["model"])
                self.cache.set(cache_key, response)
                return response
            except Exception as exc:
                errors.append({"provider": provider_name, "error": "proveedor_no_disponible"})
                if self.logger:
                    self.logger.warning("AI provider failed: %s (%s)", provider_name, type(exc).__name__)
                await asyncio.sleep(0)

        fallback = self._offline_response(clean_text, profile)
        return {
            "text": fallback,
            "provider": "offline",
            "model": "local-rules",
            "profile": profile,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "fallback_errors": errors,
            "cached": False,
        }

    def _provider_order(self, provider: str, allow_external: bool = False) -> list[str]:
        provider = (provider or "auto").lower()
        if provider == "offline" or not self.external_ai_enabled or not allow_external:
            return []
        if provider == "auto":
            return self.default_order
        if provider not in self.providers:
            return self.default_order
        return [provider] + [name for name in self.default_order if name != provider]

    def _offline_response(self, text: str, profile: str) -> str:
        upper = text.upper()
        if profile == "sign_correction":
            rules = {
                "HOLA": "Hola, buenos dias.",
                "GRACIAS": "Muchas gracias.",
                "AYUDA": "Necesito ayuda, por favor.",
                "YO DOLOR CABEZA": "Tengo dolor de cabeza.",
                "YO HOSPITAL NECESITAR": "Necesito ir al hospital.",
            }
            return rules.get(upper, f"{text.capitalize()}.")
        if "explica" in text.lower() or profile == "dictionary_tutor":
            return "Modo offline: revisa la imagen de la sena, practica lentamente y compara la posicion de la mano con el glosario local."
        return "Modo offline activo. Puedo ayudarte con reglas locales basicas; configura una API IA para respuestas avanzadas."
