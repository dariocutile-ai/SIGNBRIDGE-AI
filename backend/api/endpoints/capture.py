"""Captura de muestras de señas estáticas."""

import pandas as pd
import re
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from backend.api.schemas import CaptureData
from backend.core.runtime import (
    DATA_FILE,
    get_dataset_feature_count,
    limiter,
    logger,
    model_manager,
    require_operator_token,
    validate_landmarks,
)

router = APIRouter()


@router.post("/capture")
@router.post("/api/capture")
@limiter.limit("60/minute")
def capture_sign(request: Request, data: CaptureData, _: str = Depends(require_operator_token)):
    validate_landmarks(data.landmarks)

    label = data.label.strip().upper()
    if not label or not re.fullmatch(r"[\w -]{1,80}", label, flags=re.UNICODE):
        raise HTTPException(status_code=422, detail="La etiqueta de la seña es obligatoria.")

    dataset_features = get_dataset_feature_count()
    if dataset_features is not None and dataset_features != len(data.landmarks):
        raise HTTPException(
            status_code=409,
            detail=(
                f"El dataset actual usa {dataset_features} valores por muestra, "
                f"pero esta captura tiene {len(data.landmarks)}. Reinicia el dataset "
                "o captura con el mismo modo de manos."
            ),
        )

    try:
        row = [label] + data.landmarks
        df = pd.DataFrame([row])

        with model_manager.file_lock:
            if not DATA_FILE.exists():
                headers = ["clase"] + [f"p{i}" for i in range(len(data.landmarks))]
                df.to_csv(DATA_FILE, index=False, header=headers)
            else:
                df.to_csv(DATA_FILE, mode="a", index=False, header=False)

        return {"status": "success", "message": f"Muestra guardada para {label}"}
    except Exception as exc:
        logger.exception("Dataset capture failed")
        raise HTTPException(status_code=500, detail="No se pudo guardar la muestra.") from exc
