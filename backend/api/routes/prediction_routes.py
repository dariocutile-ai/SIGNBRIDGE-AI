from time import perf_counter

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from backend.security.auth import require_request_operator

router = APIRouter(tags=["prediction"])


class LandmarksRequest(BaseModel):
    landmarks: list[float] = Field(min_length=63, max_length=126)


@router.post("/predict")
def predict_sign(request: Request, payload: LandmarksRequest, _: str = Depends(require_request_operator)):
    request.app.state.validate_landmarks(payload.landmarks)
    predictor = request.app.state.predictor
    if not predictor.is_ready():
        return {"prediction": "Sin modelo", "probability": 0.0}

    try:
        start = perf_counter()
        prediction, probability = predictor.predict(payload.landmarks)
        inference_ms = (perf_counter() - start) * 1000
        request.app.state.append_prediction_log(prediction, probability, len(payload.landmarks), inference_ms)
        return {"prediction": prediction, "probability": probability, "inference_ms": round(inference_ms, 2)}
    except ValueError:
        raise HTTPException(status_code=422, detail="Los datos de la predicción no son válidos.") from None

