"""Estado del servicio, modelo, actividad y estadísticas."""

import numpy as np
import pandas as pd
from backend.security.auth import get_websocket_token
from datetime import datetime
from fastapi import APIRouter
from fastapi import Depends
from fastapi import WebSocket
from fastapi import WebSocketDisconnect
from backend.core.runtime import (
    ALLOWED_LANDMARK_LENGTHS,
    API_VERSION,
    MODEL_FILE,
    PREDICTION_LOG_FILE,
    SCALER_FILE,
    TENSORFLOW_MODEL_FILE,
    ai_router,
    decode_operator_token,
    get_activity_summary,
    get_dataset_feature_count,
    get_dataset_summary,
    logger,
    predictor,
    professional_loggers,
    read_model_info,
    require_operator_token,
    settings_service,
    sign_context_manager,
    ws_manager,
)

router = APIRouter()


@router.get("/")
@router.get("/health")
@router.get("/api/health")
def read_root():
    return {
        "status": "ok",
        "message": "SignBridge AI API is available",
        "version": API_VERSION,
    }


@router.get("/api/model/status")
def model_status(_: str = Depends(require_operator_token)):
    model_updated_at = None
    active_model_file = predictor.active_model_file or MODEL_FILE
    if active_model_file.exists():
        model_updated_at = datetime.fromtimestamp(active_model_file.stat().st_mtime).isoformat()

    return {
        "ready": predictor.is_ready(),
        "model_file": str(MODEL_FILE),
        "tensorflow_model_file": str(TENSORFLOW_MODEL_FILE),
        "active_model_file": str(active_model_file),
        "model_backend": predictor.model_backend,
        "model_exists": MODEL_FILE.exists(),
        "tensorflow_model_exists": TENSORFLOW_MODEL_FILE.exists(),
        "scaler_exists": SCALER_FILE.exists(),
        "model_updated_at": model_updated_at,
        "expected_features": predictor.expected_features,
        "dataset_features": get_dataset_feature_count(),
        "allowed_features": sorted(ALLOWED_LANDMARK_LENGTHS),
        **get_dataset_summary(),
    }


@router.get("/api/model/metrics")
def model_metrics(_: str = Depends(require_operator_token)):
    info = read_model_info()
    summary = get_dataset_summary()
    return {
        "available": bool(info),
        "model_info": info,
        "dataset": summary,
        "activity": get_activity_summary(),
    }


@router.get("/api/activity/summary")
def activity_summary(_: str = Depends(require_operator_token)):
    return get_activity_summary()


@router.get("/stats/session")
@router.get("/api/stats/session")
def get_session_stats(_: str = Depends(require_operator_token)):
    if not PREDICTION_LOG_FILE.exists():
        return {
            "total_predictions": 0,
            "signs_detected": {},
            "accuracy_avg": 0,
            "confidence_avg": None,
            "top_sign": "N/A",
            "session_start": None,
            "session_duration_min": 0,
            "recent_predictions": [],
            "confidence_timeline": [],
        }

    try:
        df = pd.read_csv(PREDICTION_LOG_FILE)
        if df.empty:
            return {
                "total_predictions": 0,
                "signs_detected": {},
                "accuracy_avg": 0,
                "confidence_avg": None,
                "top_sign": "N/A",
                "session_start": None,
                "session_duration_min": 0,
                "recent_predictions": [],
                "confidence_timeline": [],
            }

        sign_col = "sign" if "sign" in df.columns else "prediction"
        conf_col = "confidence" if "confidence" in df.columns else "probability"
        df[sign_col] = df.get(sign_col, "").fillna("").astype(str)
        accepted = df[df[sign_col].str.len() > 0]

        timestamps = pd.to_datetime(df["timestamp"], errors="coerce") if "timestamp" in df.columns else None
        session_start = timestamps.min().isoformat() if timestamps is not None and timestamps.notna().any() else None
        session_duration = 0
        if timestamps is not None and timestamps.notna().any():
            session_duration = round((timestamps.max() - timestamps.min()).total_seconds() / 60, 1)

        confidence_series = df[conf_col] if conf_col in df.columns else pd.Series(dtype=float)
        confidence_timeline = []
        if timestamps is not None and conf_col in df.columns:
            timeline_df = df.copy()
            timeline_df["time"] = timestamps.dt.strftime("%H:%M")
            timeline_df["confidence"] = pd.to_numeric(timeline_df[conf_col], errors="coerce").fillna(0) * 100
            confidence_timeline = timeline_df.tail(20)[["time", "confidence"]].to_dict(orient="records")

        signs_detected = accepted[sign_col].value_counts().head(10).to_dict() if not accepted.empty else {}
        confidence_avg = (
            round(float(pd.to_numeric(confidence_series, errors="coerce").mean()) * 100, 1)
            if conf_col in df.columns and len(df)
            else None
        )
        return {
            "total_predictions": int(len(df)),
            "signs_detected": signs_detected,
            "accuracy_avg": confidence_avg if confidence_avg is not None else 0,
            "confidence_avg": confidence_avg,
            "top_sign": next(iter(signs_detected.keys()), "N/A"),
            "session_start": session_start,
            "session_duration_min": session_duration,
            "recent_predictions": df.tail(20).fillna("").to_dict(orient="records"),
            "confidence_timeline": confidence_timeline,
        }
    except Exception:
        logger.exception("Session statistics failed")
        return {"error": "No se pudieron leer las estadísticas de sesión."}


@router.get("/stats/model")
@router.get("/api/stats/model")
def get_model_stats(_: str = Depends(require_operator_token)):
    info = read_model_info()
    if not info:
        return {"error": "modelo no entrenado", "available": False}
    return {"available": True, **info}


@router.websocket("/api/ws/ai")
async def websocket_ai(websocket: WebSocket):
    token, selected_subprotocol = get_websocket_token(websocket)
    operator = decode_operator_token(token)
    if not operator:
        await websocket.close(code=1008, reason="Token de operador invalido o expirado.")
        return

    await ws_manager.connect("ai", websocket, selected_subprotocol)
    professional_loggers["websockets"].info("AI websocket connected operator=%s", operator)
    try:
        while True:
            payload = await websocket.receive_json()
            if not isinstance(payload, dict):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue
            event = payload.get("event", "chat")
            session_id = payload.get("session_id", "default")
            provider = payload.get("provider", "auto")
            if (
                not isinstance(session_id, str)
                or not session_id
                or len(session_id) > 100
                or provider not in {"auto", "offline", "gemini", "groq", "openrouter"}
            ):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue

            if event == "sign":
                sign_text = payload.get("text", "")
                confidence = payload.get("confidence", 0)
                if (
                    not isinstance(sign_text, str)
                    or not sign_text
                    or len(sign_text) > 500
                    or not isinstance(confidence, (int, float))
                    or not np.isfinite(confidence)
                    or not 0 <= confidence <= 1
                ):
                    await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                    continue
                state = sign_context_manager.add_detection(
                    session_id,
                    sign_text,
                    float(confidence),
                )
                await websocket.send_json({"event": "buffer", **state})
                continue

            profile = "sign_correction" if event == "sign_phrase" else payload.get("profile", "chat")
            message = payload.get("message") or payload.get("text") or ""
            context = payload.get("context", "")
            model = payload.get("model")
            if (
                event not in {"chat", "sign_phrase"}
                or not isinstance(message, str)
                or not message.strip()
                or len(message) > 4000
                or not isinstance(context, str)
                or len(context) > 8000
                or (model is not None and (not isinstance(model, str) or len(model) > 120))
            ):
                await websocket.send_json({"event": "error", "error": "solicitud_invalida"})
                continue
            result = await ai_router.generate(
                user_text=message,
                profile=profile,
                provider=provider,
                model=model,
                session_id=session_id,
                context=context,
                use_cache=bool(payload.get("use_cache", True)),
                allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
            )
            if payload.get("stream"):
                await websocket.send_json({"event": "start"})
                for token in result.get("text", "").split(" "):
                    if token:
                        await websocket.send_json({"event": "token", "token": f"{token} "})
                await websocket.send_json({"event": "done", **result})
            else:
                await websocket.send_json({"event": "ai_response", **result})
    except WebSocketDisconnect:
        pass
    except Exception:
        professional_loggers["websockets"].exception("AI websocket failed")
        await websocket.close(code=1011, reason="Error interno del asistente.")
    finally:
        ws_manager.disconnect("ai", websocket)
