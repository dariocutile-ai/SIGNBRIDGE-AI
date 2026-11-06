from fastapi import WebSocket


class ConnectionManager:
    """Tracks WebSocket connections by channel."""

    def __init__(self):
        self.active_connections: dict[str, set[WebSocket]] = {}

    async def connect(self, channel: str, websocket: WebSocket, subprotocol: str | None = None) -> None:
        await websocket.accept(subprotocol=subprotocol)
        self.active_connections.setdefault(channel, set()).add(websocket)

    def disconnect(self, channel: str, websocket: WebSocket) -> None:
        self.active_connections.get(channel, set()).discard(websocket)

    async def broadcast_json(self, channel: str, payload: dict) -> None:
        disconnected = []
        for websocket in self.active_connections.get(channel, set()):
            try:
                await websocket.send_json(payload)
            except Exception:
                disconnected.append(websocket)

        for websocket in disconnected:
            self.disconnect(channel, websocket)

