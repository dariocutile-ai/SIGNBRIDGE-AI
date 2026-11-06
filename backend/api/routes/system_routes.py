import asyncio
import json

from fastapi import APIRouter, HTTPException, Request, WebSocket

from backend.security.auth import get_websocket_token, require_request_operator

router = APIRouter()


@router.get("/settings")
def get_settings(request: Request):
    require_request_operator(request)
    return request.app.state.settings_service.get_app_settings()


@router.put("/settings")
async def update_settings(request: Request):
    require_request_operator(request)
    body_buffer = bytearray()
    async for chunk in request.stream():
        body_buffer.extend(chunk)
        if len(body_buffer) > 8192:
            raise HTTPException(status_code=413, detail="La solicitud de configuración es demasiado grande.")
    try:
        payload = json.loads(bytes(body_buffer) or b"{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="El JSON de configuración no es válido.") from None
    if not isinstance(payload, dict):
        raise HTTPException(status_code=422, detail="El payload de configuracion debe ser un objeto.")
    service = request.app.state.settings_service
    previous = service.get_app_settings().get("allow_external_ai", False)
    updated = service.update_app_settings(payload)
    if updated.get("allow_external_ai", False) != previous:
        request.app.state.ai_router.cache.clear()
    return updated


@router.get("/system/metrics")
def system_metrics(request: Request):
    require_request_operator(request)
    return request.app.state.metrics_service.snapshot()


@router.websocket("/ws/metrics")
async def websocket_metrics(websocket: WebSocket):
    token, selected_subprotocol = get_websocket_token(websocket)
    auth_decoder = getattr(websocket.app.state, "decode_operator_token", None)
    if not auth_decoder or not auth_decoder(token):
        await websocket.close(code=1008, reason="Token de operador invalido o expirado.")
        return

    await websocket.accept(subprotocol=selected_subprotocol)
    interval = getattr(websocket.app.state.settings, "metrics_interval_seconds", 2.0)
    try:
        while True:
            await websocket.send_json({
                "event": "metrics",
                "data": websocket.app.state.metrics_service.snapshot(),
            })
            await asyncio.sleep(interval)
    except Exception:
        websocket.app.state.logger.exception("Metrics WebSocket failed")
        return
