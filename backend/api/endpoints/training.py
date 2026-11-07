"""Entrenamiento y reinicio del modelo estático."""

import shutil
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from backend.api.schemas import TrainingJobList, TrainingJobOut, TrainingRunList
from backend.core.runtime import (
    BASE_DIR,
    DATA_FILE,
    MODEL_FILE,
    MODEL_INFO_FILE,
    SCALER_FILE,
    TENSORFLOW_MODEL_FILE,
    audit,
    limiter,
    logger,
    model_manager,
    predictor,
    read_model_info,
    require_operator_token,
    require_role,
    sqlite_store,
    training_jobs,
)
from backend.services.training_jobs import TrainingBusyError
from model_manager import MODEL_REGISTRY

router = APIRouter()


@router.post("/train")
@router.post("/api/train")
@limiter.limit("2/hour")
def train_model(request: Request, algorithm: str = "random_forest", operator: str = Depends(require_role("admin"))):
    audit(request, operator, "train_model", "requested", algorithm=algorithm)
    try:
        logger.info("Training requested. algorithm=%s", algorithm)
        ok, message = model_manager.train_model(algorithm=algorithm)
        if not ok:
            logger.warning("Training rejected. algorithm=%s message=%s", algorithm, message)
            raise HTTPException(status_code=400, detail=message)
        predictor.reload()
        model_info = read_model_info()
        logger.info("Training completed. algorithm=%s backend=%s features=%s", algorithm, predictor.model_backend, predictor.expected_features)
        return {"status": "success", "message": message, "expected_features": predictor.expected_features, "metrics": model_info}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Training failed unexpectedly. algorithm=%s", algorithm)
        raise HTTPException(status_code=500, detail="No se pudo completar el entrenamiento.") from exc


@router.post("/api/train/jobs", status_code=202, response_model=TrainingJobOut)
@limiter.limit("10/hour")
def start_training_job(request: Request, algorithm: str = "random_forest", operator: str = Depends(require_role("admin"))):
    """Encola un entrenamiento en segundo plano; consulta el avance en GET /api/train/jobs/{id}."""
    if algorithm not in MODEL_REGISTRY:
        raise HTTPException(status_code=422, detail=f"Algoritmo no válido. Opciones: {', '.join(sorted(MODEL_REGISTRY))}.")
    audit(request, operator, "train_model_job", "requested", algorithm=algorithm)
    try:
        return training_jobs.submit(algorithm, operator)
    except TrainingBusyError as busy:
        raise HTTPException(status_code=409, detail="Ya hay un entrenamiento en curso. Espera a que termine.") from busy


@router.get("/api/train/jobs", response_model=TrainingJobList)
def list_training_jobs(_: str = Depends(require_operator_token)):
    return {"jobs": training_jobs.list(), "active": training_jobs.active()}


@router.get("/api/train/jobs/{job_id}", response_model=TrainingJobOut)
def get_training_job(job_id: UUID, _: str = Depends(require_operator_token)):
    job = training_jobs.get(str(job_id))
    if not job:
        raise HTTPException(status_code=404, detail="No existe ese entrenamiento (el estado en vivo solo se conserva mientras el servidor está activo).")
    return job


@router.get("/api/train/runs", response_model=TrainingRunList)
def list_training_runs(limit: int = Query(default=30, ge=1, le=200), _: str = Depends(require_operator_token)):
    """Historial permanente de entrenamientos (para comparar versiones del modelo)."""
    return {"runs": sqlite_store.list_training_runs(limit)}


@router.delete("/reset")
@router.delete("/api/reset")
@limiter.limit("3/hour")
def reset_data(request: Request, operator: str = Depends(require_role("admin"))):
    audit(request, operator, "reset_data", "requested")
    try:
        reset_files = (DATA_FILE, MODEL_FILE, TENSORFLOW_MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE)
        existing = [path for path in reset_files if path.exists()]
        backup_dir = None
        if existing:
            backup_id = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
            backup_dir = BASE_DIR / "reset_backups" / backup_id
            backup_dir.mkdir(parents=True, exist_ok=False)
            for file_path in existing:
                shutil.copy2(file_path, backup_dir / file_path.name)

        for file_path in (DATA_FILE, MODEL_FILE, TENSORFLOW_MODEL_FILE, SCALER_FILE, MODEL_INFO_FILE):
            if file_path.exists():
                file_path.unlink()

        predictor.reload()
        return {
            "status": "success",
            "message": "Dataset y modelos activos restablecidos. Se conservó una copia de seguridad.",
            "backup_id": backup_dir.name if backup_dir else None,
        }
    except Exception as exc:
        logger.exception("Dataset and model reset failed")
        raise HTTPException(status_code=500, detail="No se pudo restablecer el dataset y los modelos.") from exc
