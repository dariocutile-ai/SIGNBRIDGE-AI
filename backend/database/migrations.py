"""Migraciones versionadas de la base SQLite.

Cada migración se aplica una sola vez y se registra en `schema_migrations`. La migración 1 es la
línea base: las tablas originales se siguen creando con `CREATE TABLE IF NOT EXISTS` en
`SQLiteStore._init_db`, por lo que en bases existentes solo se marca como aplicada.
Para cambiar el esquema, añade una entrada al final de `MIGRATIONS` (nunca edites las anteriores).
"""
import sqlite3
from datetime import UTC, datetime


def _baseline(_conn: sqlite3.Connection) -> None:
    """Esquema original (creado por SQLiteStore._init_db); sin cambios que aplicar."""


def _audit_log(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            actor TEXT NOT NULL,
            role TEXT,
            action TEXT NOT NULL,
            outcome TEXT NOT NULL,
            target TEXT,
            ip TEXT,
            detail TEXT
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log (created_at)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log (action)")


def _avatar_clips(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS avatar_clips (
            id TEXT PRIMARY KEY,
            gloss TEXT NOT NULL,
            label TEXT,
            status TEXT NOT NULL DEFAULT 'draft',
            duration REAL NOT NULL,
            fps REAL NOT NULL,
            frames INTEGER NOT NULL,
            payload TEXT NOT NULL,
            signer_code TEXT,
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL,
            validated_by TEXT,
            validated_at TEXT,
            validation_note TEXT
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_avatar_clips_gloss ON avatar_clips (gloss)")


def _training_runs(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS training_runs (
            id TEXT PRIMARY KEY,
            algorithm TEXT NOT NULL,
            status TEXT NOT NULL,
            requested_by TEXT,
            created_at TEXT NOT NULL,
            started_at TEXT,
            finished_at TEXT,
            duration_s REAL,
            samples INTEGER,
            classes INTEGER,
            accuracy REAL,
            evaluation_status TEXT,
            evaluation_method TEXT,
            message TEXT
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_training_runs_created_at ON training_runs (created_at)")


# (versión, nombre, función). Solo se añaden al final.
MIGRATIONS = [
    (1, "baseline", _baseline),
    (2, "audit_log", _audit_log),
    (3, "avatar_clips", _avatar_clips),
    (4, "training_runs", _training_runs),
]


def apply_migrations(conn: sqlite3.Connection) -> list[int]:
    """Aplica las migraciones pendientes y devuelve las versiones aplicadas en esta llamada."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )
    done = {row[0] for row in conn.execute("SELECT version FROM schema_migrations")}
    applied = []
    for version, name, migrate in MIGRATIONS:
        if version in done:
            continue
        migrate(conn)
        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (version, name, datetime.now(UTC).isoformat(timespec="seconds")),
        )
        applied.append(version)
    return applied


def current_version(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()
    return int(row[0] or 0)
