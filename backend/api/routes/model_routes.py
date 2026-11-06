from datetime import datetime

from fastapi import APIRouter, Depends, Request

from backend.security.auth import require_request_operator

router = APIRouter(prefix="/model", tags=["model"])


@router.get("/status")
def model_status(request: Request, _: str = Depends(require_request_operator)):
    model_file = request.app.state.model_file
    predictor = request.app.state.predictor
    tensorflow_model_file = request.app.state.tensorflow_model_file
    active_model_file = predictor.active_model_file or model_file
    model_updated_at = datetime.fromtimestamp(active_model_file.stat().st_mtime).isoformat() if active_model_file.exists() else None
    return {
        "ready": predictor.is_ready(),
        "model_file": str(model_file),
        "tensorflow_model_file": str(tensorflow_model_file),
        "active_model_file": str(active_model_file),
        "model_backend": predictor.model_backend,
        "model_exists": model_file.exists(),
        "tensorflow_model_exists": tensorflow_model_file.exists(),
        "scaler_exists": request.app.state.scaler_file.exists(),
        "model_updated_at": model_updated_at,
        "expected_features": predictor.expected_features,
        "dataset_features": request.app.state.get_dataset_feature_count(),
        "allowed_features": sorted(request.app.state.allowed_landmark_lengths),
        **request.app.state.get_dataset_summary(),
    }


@router.get("/metrics")
def model_metrics(request: Request, _: str = Depends(require_request_operator)):
    return {
        "available": bool(request.app.state.read_model_info()),
        "model_info": request.app.state.read_model_info(),
        "dataset": request.app.state.get_dataset_summary(),
        "activity": request.app.state.get_activity_summary(),
    }
