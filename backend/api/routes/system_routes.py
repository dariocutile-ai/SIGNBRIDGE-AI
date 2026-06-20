import asyncio

from fastapi import APIRouter, HTTPException, Request, WebSocket

router = APIRouter()


def require_request_operator(request: Request) -> str:
    auth_decoder = getattr(request.app.state, "decode_operator_token", None)
    authorization = request.headers.get("authorization", "")
    token = ""
    if authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    if auth_decoder and auth_decoder(token):
        return token
    raise HTTPException(status_code=401, detail="Token de operador invalido o expirado.")


@router.get("/settings")
def get_settings(request: Request):
    require_request_operator(request)
    return request.app.state.settings_service.get_app_settings()


@router.put("/settings")
async def update_settings(request: Request):
    require_request_operator(request)
    payload = await request.json()
    if not isinstance(payload, dict):
        raise HTTPException(status_code=422, detail="El payload de configuracion debe ser un objeto.")
    return request.app.state.settings_service.update_app_settings(payload)


@router.get("/system/metrics")
def system_metrics(request: Request):
    require_request_operator(request)
    return request.app.state.metrics_service.snapshot()


@router.websocket("/ws/metrics")
async def websocket_metrics(websocket: WebSocket):
    token = websocket.query_params.get("token")
    auth_decoder = getattr(websocket.app.state, "decode_operator_token", None)
    if auth_decoder and not auth_decoder(token):
        await websocket.close(code=1008, reason="Token de operador invalido o expirado.")
        return

    await websocket.accept()
    interval = getattr(websocket.app.state.settings, "metrics_interval_seconds", 2.0)
    try:
        while True:
            await websocket.send_json({
                "event": "metrics",
                "data": websocket.app.state.metrics_service.snapshot(),
            })
            await asyncio.sleep(interval)
    except Exception:
        return
