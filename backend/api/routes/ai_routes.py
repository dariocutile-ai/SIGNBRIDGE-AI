from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from backend.security.auth import require_request_operator

router = APIRouter(prefix="/ai", tags=["ai"])


class AIChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    provider: str = Field(default="auto", pattern="^(auto|offline|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)
    session_id: str = Field(default="default", min_length=1, max_length=100)
    profile: str = Field(default="chat", max_length=40)
    context: str = Field(default="", max_length=8000)
    use_cache: bool = True


@router.get("/status")
def ai_status(request: Request, _: str = Depends(require_request_operator)):
    return {"status": "ready", **request.app.state.ai_router.status()}


@router.post("/chat")
async def ai_chat(request: Request, payload: AIChatRequest, _: str = Depends(require_request_operator)):
    try:
        allow_external = request.app.state.settings_service.get_app_settings().get("allow_external_ai", False)
        return await request.app.state.ai_service.chat(payload, allow_external=allow_external)
    except ValueError:
        raise HTTPException(status_code=422, detail="La solicitud del asistente no es válida.") from None
    except Exception as exc:
        request.app.state.logger.exception("Versioned AI request failed")
        raise HTTPException(status_code=502, detail="El asistente no está disponible en este momento.") from exc

