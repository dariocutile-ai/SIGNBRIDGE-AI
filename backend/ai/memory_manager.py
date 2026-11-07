import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from threading import Lock


class MemoryManager:
    """SQLite-backed conversation memory for AI context and auditability."""

    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        """Commit or roll back one operation, then always release its handle."""
        conn = self._connect()
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._lock, self._connection() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS ai_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    provider TEXT,
                    model TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_ai_messages_session_created
                ON ai_messages(session_id, created_at)
                """
            )

    def add_message(
        self,
        session_id: str,
        role: str,
        content: str,
        provider: str | None = None,
        model: str | None = None,
    ) -> None:
        with self._lock, self._connection() as conn:
            conn.execute(
                """
                INSERT INTO ai_messages(session_id, role, content, provider, model)
                VALUES (?, ?, ?, ?, ?)
                """,
                (session_id, role, content, provider, model),
            )

    def recent_messages(self, session_id: str, limit: int = 8) -> list[dict]:
        with self._lock, self._connection() as conn:
            rows = conn.execute(
                """
                SELECT role, content, provider, model, created_at
                FROM ai_messages
                WHERE session_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (session_id, limit),
            ).fetchall()
        return [dict(row) for row in reversed(rows)]

    def summarize_recent(self, session_id: str, limit: int = 8) -> str:
        messages = self.recent_messages(session_id, limit=limit)
        return "\n".join(f"{item['role']}: {item['content']}" for item in messages)

    def clear_all(self) -> int:
        """Delete persisted conversation text at the operator's explicit request."""
        with self._lock, self._connection() as conn:
            cursor = conn.execute("DELETE FROM ai_messages")
            return cursor.rowcount

