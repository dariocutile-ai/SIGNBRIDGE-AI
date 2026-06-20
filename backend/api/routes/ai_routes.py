from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

router = APIRouter(prefix="/ai", tags=["ai"])


class AIChatRequest(BaseModel):
    message: str
    provider: str = "auto"
    model: str | None = None
    session_id: str = "default"
    profile: str = "chat"
    context: str = ""
    use_cache: bool = True


@router.get("/status")
def ai_status(request: Request):
    return {"status": "ready", **request.app.state.ai_router.status()}


@router.post("/chat")
async def ai_chat(request: Request, payload: AIChatRequest):
    try:
        return await request.app.state.ai_service.chat(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

