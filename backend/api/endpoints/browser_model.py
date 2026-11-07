"""Modelo para ejecutar en el navegador (ONNX) y registro de las predicciones locales."""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse

from backend.api.schemas import BrowserModelStatus, PredictionRecord
from backend.core.runtime import (
    BROWSER_MODEL_DIR,
    append_prediction_log,
    limiter,
    predictor,
    refresh_browser_model,
    require_operator_token,
)

router = APIRouter()


@router.get("/api/model/browser", response_model=BrowserModelStatus)
def browser_model_status(_: str = Depends(require_operator_token)):
    """Información del modelo ONNX del navegador; lo exporta (o actualiza) si hace falta."""
    if not predictor.is_ready():
        return {"available": False, "reason": "No hay un modelo entrenado."}
    info = refresh_browser_model()
    if info is None:
        return {"available": False, "reason": "El modelo activo no se puede ejecutar en el navegador (solo modelos de scikit-learn)."}
    return {"available": True, "info": info.to_dict()}


@router.get("/api/model/browser/file")
def browser_model_file(_: str = Depends(require_operator_token)):
    info = refresh_browser_model()
    onnx = BROWSER_MODEL_DIR / "sign_model.onnx"
    if info is None or not onnx.is_file():
        raise HTTPException(status_code=404, detail="No hay un modelo disponible para el navegador.")
    # `no-cache` + ETag: el navegador reutiliza el archivo solo si sigue siendo el mismo modelo.
    return FileResponse(
        onnx,
        media_type="application/octet-stream",
        headers={"ETag": f'"{info.sha256}"', "Cache-Control": "private, no-cache"},
    )


@router.post("/api/predictions/record", status_code=204)
@limiter.limit("600/minute")
def record_browser_prediction(request: Request, data: PredictionRecord, _: str = Depends(require_operator_token)):
    """Guarda solo etiqueta, confianza y tiempo de una predicción local, para que el panel siga mostrando actividad."""
    append_prediction_log(data.prediction, data.probability, int(predictor.expected_features or 0), data.inference_ms)
