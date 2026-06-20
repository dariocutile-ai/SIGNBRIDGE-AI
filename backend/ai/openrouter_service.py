import asyncio
import json
import os
import urllib.error
import urllib.request
from typing import Any


class OpenRouterService:
    provider = "openrouter"

    def __init__(self, api_key: str | None = None, model: str | None = None, timeout_seconds: int = 30):
        self.api_key = (api_key or os.getenv("OPENROUTER_API_KEY", "")).strip()
        self.model = (model or os.getenv("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct")).strip()
        self.timeout_seconds = timeout_seconds
        self.site_url = os.getenv("OPENROUTER_SITE_URL", "http://127.0.0.1:8080").strip()
        self.app_name = os.getenv("OPENROUTER_APP_NAME", "SignBridge").strip()

    def is_configured(self) -> bool:
        return bool(self.api_key)

    async def generate(
        self,
        messages: list[dict[str, str]],
        model: str | None = None,
        temperature: float = 0.35,
        max_tokens: int = 700,
    ) -> dict[str, Any]:
        if not self.is_configured():
            raise RuntimeError("OPENROUTER_API_KEY no configurada.")

        selected_model = model or self.model
        payload = {
            "model": selected_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": self.site_url,
            "X-Title": self.app_name,
        }
        data = await asyncio.to_thread(
            self._post_json,
            "https://openrouter.ai/api/v1/chat/completions",
            headers,
            payload,
        )
        text = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
        if not text:
            raise RuntimeError("OpenRouter no devolvio texto util.")
        return {"provider": self.provider, "model": selected_model, "text": text, "raw": data}

    def _post_json(self, url: str, headers: dict[str, str], payload: dict[str, Any]) -> dict[str, Any]:
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"OpenRouter HTTP {exc.code}: {detail[:500]}") from exc

