import hashlib
import json
import time
from threading import Lock
from typing import Any


class AICache:
    """Small in-memory TTL cache to avoid repeated AI calls for the same phrase."""

    def __init__(self, ttl_seconds: int = 900, max_items: int = 256):
        self.ttl_seconds = ttl_seconds
        self.max_items = max_items
        self._items: dict[str, tuple[float, dict[str, Any]]] = {}
        self._lock = Lock()

    def make_key(self, payload: dict[str, Any]) -> str:
        normalized = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
        return hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    def get(self, key: str) -> dict[str, Any] | None:
        with self._lock:
            item = self._items.get(key)
            if not item:
                return None

            expires_at, value = item
            if expires_at < time.time():
                self._items.pop(key, None)
                return None

            return value.copy()

    def set(self, key: str, value: dict[str, Any]) -> None:
        with self._lock:
            if len(self._items) >= self.max_items:
                oldest_key = min(self._items, key=lambda item_key: self._items[item_key][0])
                self._items.pop(oldest_key, None)

            self._items[key] = (time.time() + self.ttl_seconds, value.copy())

    def stats(self) -> dict[str, Any]:
        with self._lock:
            now = time.time()
            alive = {key: item for key, item in self._items.items() if item[0] >= now}
            self._items = alive
            return {"items": len(self._items), "ttl_seconds": self.ttl_seconds}

