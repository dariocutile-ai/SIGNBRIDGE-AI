import json
import sqlite3
from datetime import UTC
from pathlib import Path
from threading import Lock
from typing import Any

from backend.database.migrations import apply_migrations, current_version


class SQLiteStore:
    """Small operational store for settings, metrics and sessions."""

    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA secure_delete = ON")
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS system_metrics (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    category TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    operator TEXT,
                    context TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS detections (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
                    sign TEXT NOT NULL,
                    confidence REAL DEFAULT 0,
                    inference_ms REAL DEFAULT 0,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
                    title TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sign_sequences (
                    id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    participant_hash TEXT NOT NULL,
                    frame_count INTEGER NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    feature_version TEXT NOT NULL,
                    encrypted_payload BLOB NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_sign_sequences_label_participant "
                "ON sign_sequences(label, participant_hash)"
            )

        with self._lock, self._connect() as conn:
            apply_migrations(conn)

    def schema_version(self) -> int:
        with self._lock, self._connect() as conn:
            return current_version(conn)

    def record_audit(
        self,
        actor: str,
        action: str,
        outcome: str,
        *,
        role: str | None = None,
        target: str | None = None,
        ip: str | None = None,
        detail: dict[str, Any] | None = None,
    ) -> None:
        from datetime import datetime

        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO audit_log (created_at, actor, role, action, outcome, target, ip, detail)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    datetime.now(UTC).isoformat(timespec="seconds"),
                    actor[:64],
                    role,
                    action[:64],
                    outcome[:32],
                    target[:200] if target else None,
                    ip,
                    json.dumps(detail, ensure_ascii=False)[:1000] if detail else None,
                ),
            )

    def get_audit_log(self, limit: int = 100, action: str | None = None) -> list[dict[str, Any]]:
        limit = max(1, min(int(limit), 500))
        query = "SELECT id, created_at, actor, role, action, outcome, target, ip, detail FROM audit_log"
        params: list[Any] = []
        if action:
            query += " WHERE action = ?"
            params.append(action)
        query += " ORDER BY id DESC LIMIT ?"
        params.append(limit)
        with self._lock, self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]

    # ------------------------------------------------------------------ historial de entrenamientos
    def record_training_run(self, run: dict[str, Any]) -> None:
        metrics = run.get("metrics") or {}
        classes = metrics.get("classes")
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO training_runs
                    (id, algorithm, status, requested_by, created_at, started_at, finished_at, duration_s,
                     samples, classes, accuracy, evaluation_status, evaluation_method, message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run["id"], run["algorithm"], run["status"], run.get("requested_by"), run["created_at"],
                    run.get("started_at"), run.get("finished_at"), run.get("duration_s"),
                    metrics.get("processed_samples"),
                    len(classes) if isinstance(classes, list) else metrics.get("class_count"),
                    metrics.get("accuracy_percent"),
                    metrics.get("evaluation_status"), metrics.get("evaluation_method"),
                    (run.get("message") or "")[:300],
                ),
            )

    def list_training_runs(self, limit: int = 30) -> list[dict[str, Any]]:
        limit = max(1, min(int(limit), 200))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM training_runs ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(row) for row in rows]

    # ------------------------------------------------------------------ clips del avatar
    _CLIP_COLUMNS = (
        "id, gloss, label, status, duration, fps, frames, payload, signer_code, "
        "created_by, created_at, validated_by, validated_at, validation_note"
    )

    @staticmethod
    def _clip_row(row: sqlite3.Row) -> dict[str, Any]:
        data = dict(row)
        data["keys"] = json.loads(data.pop("payload"))
        return data

    def add_avatar_clip(
        self,
        clip_id: str,
        gloss: str,
        label: str | None,
        keys: list[dict[str, Any]],
        *,
        duration: float,
        fps: float,
        signer_code: str | None,
        created_by: str,
    ) -> None:
        from datetime import datetime

        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO avatar_clips
                    (id, gloss, label, status, duration, fps, frames, payload, signer_code, created_by, created_at)
                VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clip_id, gloss, label, duration, fps, len(keys),
                    json.dumps(keys, separators=(",", ":")), signer_code, created_by,
                    datetime.now(UTC).isoformat(timespec="seconds"),
                ),
            )

    def list_avatar_clips(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                f"SELECT {self._CLIP_COLUMNS} FROM avatar_clips ORDER BY gloss, created_at DESC"
            ).fetchall()
        return [self._clip_row(row) for row in rows]

    def validate_avatar_clip(self, clip_id: str, validated_by: str, note: str | None) -> bool:
        from datetime import datetime

        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                "UPDATE avatar_clips SET status = 'validated', validated_by = ?, validated_at = ?, validation_note = ? WHERE id = ?",
                (validated_by, datetime.now(UTC).isoformat(timespec="seconds"), note, clip_id),
            )
            return cursor.rowcount > 0

    def delete_avatar_clip(self, clip_id: str) -> bool:
        with self._lock, self._connect() as conn:
            return conn.execute("DELETE FROM avatar_clips WHERE id = ?", (clip_id,)).rowcount > 0

    def record_metric(self, category: str, payload: dict[str, Any]) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO system_metrics(category, payload) VALUES (?, ?)",
                (category, json.dumps(payload, ensure_ascii=False, default=str)),
            )

    def get_setting(self, key: str, default: Any = None) -> Any:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
        if not row:
            return default
        try:
            return json.loads(row["value"])
        except json.JSONDecodeError:
            return row["value"]

    def set_setting(self, key: str, value: Any) -> None:
        encoded = json.dumps(value, ensure_ascii=False, default=str)
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
                """,
                (key, encoded),
            )

    def record_detection(
        self,
        sign: str,
        confidence: float = 0,
        inference_ms: float = 0,
        session_id: str = "default",
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO detections(session_id, sign, confidence, inference_ms)
                VALUES (?, ?, ?, ?)
                """,
                (session_id, sign, confidence, inference_ms),
            )

    # ── Session management (I-06) ──────────────────────────────────────

    def create_session(
        self,
        session_id: str,
        operator: str,
        context: str = "general",
    ) -> None:
        """Register or refresh an operator session."""
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sessions(id, operator, context)
                VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    operator = excluded.operator,
                    context  = excluded.context,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (session_id, operator, context),
            )

    def touch_session(self, session_id: str) -> None:
        """Update the last-activity timestamp of a session."""
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (session_id,),
            )

    def get_recent_sessions(self, limit: int = 20) -> list[dict[str, Any]]:
        """Return the most recent operator sessions."""
        safe_limit = max(1, min(int(limit), 200))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT s.id, s.operator, s.context, s.created_at, s.updated_at,
                       COUNT(d.id) AS detection_count
                FROM sessions s
                LEFT JOIN detections d ON d.session_id = s.id
                GROUP BY s.id
                ORDER BY s.updated_at DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
        return [dict(row) for row in rows]

    # ── Conversation management (I-06) ─────────────────────────────────

    def create_conversation(
        self,
        session_id: str,
        title: str = "",
    ) -> int:
        """Create a conversation record linked to a session and return its id."""
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO conversations(session_id, title)
                VALUES (?, ?)
                """,
                (session_id, title or "Conversación"),
            )
            return cursor.lastrowid or 0

    def get_session_conversations(self, session_id: str) -> list[dict[str, Any]]:
        """Return conversations belonging to a session."""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, session_id, title, created_at, updated_at
                FROM conversations
                WHERE session_id = ?
                ORDER BY created_at DESC
                """,
                (session_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def record_sign_sequence(
        self,
        sequence_id: str,
        label: str,
        participant_hash: str,
        frame_count: int,
        duration_ms: int,
        feature_version: str,
        encrypted_payload: bytes,
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sign_sequences(
                    id, label, participant_hash, frame_count, duration_ms,
                    feature_version, encrypted_payload
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sequence_id,
                    label,
                    participant_hash,
                    frame_count,
                    duration_ms,
                    feature_version,
                    sqlite3.Binary(encrypted_payload),
                ),
            )

    def get_sign_sequence_summary(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            totals = conn.execute(
                "SELECT COUNT(*) AS sequences, COUNT(DISTINCT participant_hash) AS participants "
                "FROM sign_sequences"
            ).fetchone()
            rows = conn.execute(
                """
                SELECT label, COUNT(*) AS sequences,
                       COUNT(DISTINCT participant_hash) AS participants,
                       AVG(frame_count) AS average_frames
                FROM sign_sequences
                GROUP BY label
                ORDER BY label COLLATE NOCASE
                """
            ).fetchall()
        return {
            "sequences": int(totals["sequences"]),
            "participants": int(totals["participants"]),
            "classes": [
                {
                    "label": row["label"],
                    "sequences": int(row["sequences"]),
                    "participants": int(row["participants"]),
                    "average_frames": round(float(row["average_frames"] or 0), 1),
                }
                for row in rows
            ],
        }

    def get_sign_sequence_records(self, limit: int = 100) -> list[dict[str, Any]]:
        safe_limit = max(1, min(int(limit), 500))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, label, frame_count, duration_ms, created_at
                FROM sign_sequences
                ORDER BY created_at DESC, id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
        return [dict(row) for row in rows]

    def get_sign_sequences_for_training(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, label, participant_hash, frame_count, duration_ms,
                       feature_version, encrypted_payload, created_at
                FROM sign_sequences
                ORDER BY created_at, id
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def get_sign_sequence_payloads_for_participant(self, participant_hash: str) -> list[bytes]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT encrypted_payload FROM sign_sequences WHERE participant_hash = ?",
                (participant_hash,),
            ).fetchall()
        return [bytes(row["encrypted_payload"]) for row in rows]

    def get_sign_sequence_ids(self, feature_version: str) -> list[str]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id FROM sign_sequences WHERE feature_version = ? ORDER BY id",
                (feature_version,),
            ).fetchall()
        return [str(row["id"]) for row in rows]

    def delete_sign_sequence(self, sequence_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cursor = conn.execute("DELETE FROM sign_sequences WHERE id = ?", (sequence_id,))
            return cursor.rowcount > 0

    def delete_all_sign_sequences(self) -> int:
        with self._lock, self._connect() as conn:
            cursor = conn.execute("DELETE FROM sign_sequences")
            return int(cursor.rowcount)
