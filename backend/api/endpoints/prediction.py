"""Predicción de señas (REST y WebSocket)."""

from backend.security.auth import get_websocket_token
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from fastapi import WebSocket
from fastapi import WebSocketDisconnect
from time import perf_counter
from backend.api.schemas import LandmarksData
from backend.core.runtime import (
    ALLOWED_LANDMARK_LENGTHS,
    append_prediction_log,
    decode_operator_token,
    limiter,
    logger,
    predictor,
    require_operator_token,
    validate_landmarks,
)

router = APIRouter()


@router.post("/predict")
@router.post("/api/predict")
@limiter.limit("300/minute")
def predict_sign(request: Request, data: LandmarksData, _: str = Depends(require_operator_token)):
    validate_landmarks(data.landmarks)

    if not predictor.is_ready():
        return {"prediction": "Sin modelo", "probability": 0.0}

    try:
        start = perf_counter()
        prediction, probability = predictor.predict(data.landmarks)
        inference_ms = (perf_counter() - start) * 1000
        append_prediction_log(prediction, probability, len(data.landmarks), inference_ms)
        return {"prediction": prediction, "probability": probability, "inference_ms": round(inference_ms, 2)}
    except ValueError:
        raise HTTPException(status_code=422, detail="Los datos de la predicción no son válidos.") from None
    except Exception as exc:
        logger.exception("Prediction failed")
        raise HTTPException(status_code=500, detail="No se pudo procesar la predicción.") from exc


@router.websocket("/ws/predict")
@router.websocket("/api/ws/predict")
async def websocket_predict(websocket: WebSocket):
    token, selected_subprotocol = get_websocket_token(websocket)
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008, reason="Autenticación requerida.")
        return

    await websocket.accept(subprotocol=selected_subprotocol)
    logger.info("Prediction WebSocket connected: %s", websocket.client)
    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                await websocket.send_json({"error": "solicitud_invalida"})
                continue
            landmarks = data.get("landmarks", [])
            if not isinstance(landmarks, list) or len(landmarks) not in ALLOWED_LANDMARK_LENGTHS:
                logger.warning("Prediction WebSocket rejected malformed landmarks payload")
                await websocket.send_json({"error": "landmarks_invalidos"})
                continue
            try:
                validate_landmarks(landmarks)
            except HTTPException:
                await websocket.send_json({"error": "landmarks_invalidos"})
                continue

            if not predictor.is_ready():
                await websocket.send_json({"prediction": "Sin modelo", "probability": 0.0})
                continue

            start = perf_counter()
            prediction, probability = predictor.predict(landmarks)
            inference_ms = (perf_counter() - start) * 1000
            append_prediction_log(prediction, probability, len(landmarks), inference_ms)
            await websocket.send_json(
                {
                    "prediction": prediction,
                    "probability": probability,
                    "inference_ms": round(inference_ms, 2),
                }
            )
    except WebSocketDisconnect:
        logger.info("Prediction WebSocket disconnected: %s", websocket.client)
    except Exception:
        logger.exception("Prediction WebSocket failed.")
        await websocket.close(code=1011, reason="Error interno de predicción.")
