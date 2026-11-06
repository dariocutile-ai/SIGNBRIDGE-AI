from fastapi import APIRouter, Depends, HTTPException, Request

from backend.security.auth import require_request_operator

router = APIRouter(tags=["training"])


@router.post("/train")
def train_model(request: Request, algorithm: str = "random_forest", _: str = Depends(require_request_operator)):
    try:
        ok, message = request.app.state.model_manager.train_model(algorithm=algorithm)
        if not ok:
            raise HTTPException(status_code=400, detail=message)
        request.app.state.predictor.reload()
        return {
            "status": "success",
            "message": message,
            "expected_features": request.app.state.predictor.expected_features,
            "metrics": request.app.state.read_model_info(),
        }
    except HTTPException:
        raise
    except Exception as exc:
        request.app.state.logger.exception("Versioned model training failed")
        raise HTTPException(status_code=500, detail="No se pudo completar el entrenamiento.") from exc

