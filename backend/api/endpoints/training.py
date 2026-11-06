"""Entrenamiento y reinicio del modelo estático."""

import shutil
from datetime import datetime
from datetime import timezone
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from backend.core.runtime import (
    BASE_DIR,
    DATA_FILE,
    MODEL_FILE,
    MODEL_INFO_FILE,
    SCALER_FILE,
    TENSORFLOW_MODEL_FILE,
    limiter,
    logger,
    model_manager,
    predictor,
    read_model_info,
    require_operator_token,
)

from backend.core.runtime import audit, require_role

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
            backup_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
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
