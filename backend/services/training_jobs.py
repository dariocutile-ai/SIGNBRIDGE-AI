"""Entrenamiento del modelo estático en segundo plano.

Un único trabajador ejecuta los entrenamientos de uno en uno (el modelo y el dataset son únicos), de modo
que la API sigue respondiendo mientras se entrena. Cada trabajo queda registrado en memoria (estado en vivo)
y, al terminar, en la tabla `training_runs` (historial permanente para comparar versiones).
"""
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

ACTIVE_STATES = {"queued", "running"}
MAX_REMEMBERED_JOBS = 50


class TrainingBusyError(RuntimeError):
    """Ya hay un entrenamiento en cola o en ejecución."""

    def __init__(self, job: dict[str, Any]):
        super().__init__("Ya hay un entrenamiento en curso.")
        self.job = job


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class TrainingJobManager:
    def __init__(
        self,
        train: Callable[[str], tuple[bool, str]],
        after_success: Callable[[], dict[str, Any]],
        record_run: Callable[[dict[str, Any]], None],
        logger=None,
    ) -> None:
        """
        train(algorithm) -> (ok, mensaje); after_success() recarga el predictor y devuelve las métricas;
        record_run(run) guarda el resultado en el historial.
        """
        self._train = train
        self._after_success = after_success
        self._record_run = record_run
        self._logger = logger
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="training")
        self._jobs: dict[str, dict[str, Any]] = {}
        self._order: list[str] = []
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ consulta
    def get(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._jobs.get(job_id)
            return dict(job) if job else None

    def list(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(self._jobs[job_id]) for job_id in reversed(self._order[-limit:])]

    def active(self) -> dict[str, Any] | None:
        with self._lock:
            for job_id in reversed(self._order):
                if self._jobs[job_id]["status"] in ACTIVE_STATES:
                    return dict(self._jobs[job_id])
        return None

    # ------------------------------------------------------------------ envío
    def submit(self, algorithm: str, requested_by: str) -> dict[str, Any]:
        with self._lock:
            for job_id in reversed(self._order):
                if self._jobs[job_id]["status"] in ACTIVE_STATES:
                    raise TrainingBusyError(dict(self._jobs[job_id]))
            job = {
                "id": str(uuid4()),
                "algorithm": algorithm,
                "status": "queued",
                "requested_by": requested_by,
                "created_at": _now(),
                "started_at": None,
                "finished_at": None,
                "duration_s": None,
                "message": "En cola.",
                "metrics": None,
            }
            self._jobs[job["id"]] = job
            self._order.append(job["id"])
            while len(self._order) > MAX_REMEMBERED_JOBS:
                self._jobs.pop(self._order.pop(0), None)
            snapshot = dict(job)
        self._executor.submit(self._run, job["id"])
        return snapshot

    # ------------------------------------------------------------------ ejecución
    def _update(self, job_id: str, **changes: Any) -> None:
        with self._lock:
            self._jobs[job_id].update(changes)

    def _run(self, job_id: str) -> None:
        job = self.get(job_id)
        if not job:
            return
        started = time.monotonic()
        self._update(job_id, status="running", started_at=_now(), message="Entrenando…")
        status, message, metrics = "failed", "No se pudo completar el entrenamiento.", None
        try:
            ok, message = self._train(job["algorithm"])
            if ok:
                metrics = self._after_success()
                status = "succeeded"
            else:
                status = "failed"
        except Exception:  # el detalle va al registro; al usuario se le da un mensaje genérico
            if self._logger:
                self._logger.exception("Training job failed unexpectedly. job=%s", job_id)
            message = "No se pudo completar el entrenamiento."
        duration = round(time.monotonic() - started, 2)
        self._update(job_id, status=status, finished_at=_now(), duration_s=duration, message=message, metrics=metrics)
        try:
            self._record_run({**self.get(job_id)})
        except Exception:
            if self._logger:
                self._logger.exception("Could not record training run. job=%s", job_id)
