import asyncio
import json
import os
import urllib.error
import urllib.request
from typing import Any


class GroqService:
    provider = "groq"

    def __init__(self, api_key: str | None = None, model: str | None = None, timeout_seconds: int = 20):
        self.api_key = (api_key or os.getenv("GROQ_API_KEY", "")).strip()
        self.model = (model or os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")).strip()
        self.timeout_seconds = timeout_seconds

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
            raise RuntimeError("GROQ_API_KEY no configurada.")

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
        }
        data = await asyncio.to_thread(
            self._post_json,
            "https://api.groq.com/openai/v1/chat/completions",
            headers,
            payload,
        )
        text = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
        if not text:
            raise RuntimeError("Groq no devolvio texto util.")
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
            raise RuntimeError(f"Groq HTTP {exc.code}: {detail[:500]}") from exc

