from collections.abc import AsyncGenerator
from typing import Any


class AIService:
    def __init__(self, ai_router, sign_context_manager, sqlite_store):
        self.ai_router = ai_router
        self.sign_context_manager = sign_context_manager
        self.sqlite_store = sqlite_store

    async def chat(self, payload, *, allow_external: bool = False) -> dict[str, Any]:
        result = await self.ai_router.generate(
            user_text=payload.message,
            profile=payload.profile,
            provider=payload.provider,
            model=payload.model,
            session_id=payload.session_id,
            context=payload.context,
            use_cache=payload.use_cache,
            allow_external=allow_external,
        )
        self.sqlite_store.record_metric(
            "ai_chat",
            {
                "provider": result.get("provider"),
                "model": result.get("model"),
                "latency_ms": result.get("latency_ms"),
                "cached": result.get("cached"),
            },
        )
        return result

    async def stream_chat(self, **kwargs) -> AsyncGenerator[dict[str, Any], None]:
        yield {"event": "start"}
        result = await self.ai_router.generate(**kwargs)
        words = result.get("text", "").split(" ")
        for word in words:
            if word:
                yield {"event": "token", "token": f"{word} "}
        yield {"event": "done", **result}

