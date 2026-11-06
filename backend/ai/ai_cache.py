import hashlib
import json
import sqlite3
import time
from pathlib import Path
from threading import Lock
from typing import Any


class AICache:
    """TTL cache for AI responses, backed by SQLite for persistence across restarts.

    Maintains the same public API as the original in-memory implementation so
    that existing callers (AIRouter, api_server) require no changes.

    The SQLite database is stored next to the main application database and
    uses WAL journal mode for concurrent read performance.
    """

    def __init__(
        self,
        ttl_seconds: int = 900,
        max_items: int = 256,
        db_path: str | Path | None = None,
    ):
        self.ttl_seconds = ttl_seconds
        self.max_items = max_items
        self._lock = Lock()

        # Fallback: in-memory if no path given (tests, one-off scripts)
        if db_path is None:
            self._db_path = ":memory:"
        else:
            self._db_path = str(db_path)

        self._conn = self._connect()
        self._ensure_schema()

    # ── Internal helpers ──────────────────────────────────────

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path, check_same_thread=False)
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _ensure_schema(self) -> None:
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ai_cache (
                key       TEXT PRIMARY KEY,
                value     TEXT    NOT NULL,
                expires_at REAL  NOT NULL
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_cache_expires ON ai_cache(expires_at)"
        )
        self._conn.commit()

    # ── Public API (unchanged signatures) ─────────────────────

    def make_key(self, payload: dict[str, Any]) -> str:
        normalized = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
        return hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    def get(self, key: str) -> dict[str, Any] | None:
        with self._lock:
            now = time.time()
            row = self._conn.execute(
                "SELECT value, expires_at FROM ai_cache WHERE key = ?", (key,)
            ).fetchone()
            if not row:
                return None
            value_json, expires_at = row
            if expires_at < now:
                self._conn.execute("DELETE FROM ai_cache WHERE key = ?", (key,))
                self._conn.commit()
                return None
            try:
                return json.loads(value_json)
            except (json.JSONDecodeError, TypeError):
                self._conn.execute("DELETE FROM ai_cache WHERE key = ?", (key,))
                self._conn.commit()
                return None

    def set(self, key: str, value: dict[str, Any]) -> None:
        with self._lock:
            now = time.time()
            # Purge expired entries first
            self._conn.execute("DELETE FROM ai_cache WHERE expires_at < ?", (now,))

            # Enforce max_items by removing the oldest if at capacity
            count = self._conn.execute("SELECT COUNT(*) FROM ai_cache").fetchone()[0]
            if count >= self.max_items:
                self._conn.execute(
                    """
                    DELETE FROM ai_cache WHERE key IN (
                        SELECT key FROM ai_cache ORDER BY expires_at ASC LIMIT ?
                    )
                    """,
                    (max(1, count - self.max_items + 1),),
                )

            value_json = json.dumps(value, ensure_ascii=False, default=str)
            self._conn.execute(
                """
                INSERT INTO ai_cache (key, value, expires_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at
                """,
                (key, value_json, now + self.ttl_seconds),
            )
            self._conn.commit()

    def stats(self) -> dict[str, Any]:
        with self._lock:
            now = time.time()
            self._conn.execute("DELETE FROM ai_cache WHERE expires_at < ?", (now,))
            self._conn.commit()
            count = self._conn.execute("SELECT COUNT(*) FROM ai_cache").fetchone()[0]
            return {"items": count, "ttl_seconds": self.ttl_seconds, "persistent": True}

    def clear(self) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM ai_cache")
            self._conn.commit()
