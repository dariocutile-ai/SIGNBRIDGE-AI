"""Asistente de IA (REST y WebSocket)."""

from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from backend.api.schemas import AIChatData, AISignPhraseData, SignBufferData
from backend.core.runtime import (
    BASE_DIR,
    ai_router,
    ai_service,
    limiter,
    memory_manager,
    nlp_engine,
    professional_loggers,
    require_operator_token,
    settings_service,
    sign_context_manager,
)

from backend.core.runtime import audit, require_role

router = APIRouter()


@router.get("/api/ai/status")
def ai_status(_: str = Depends(require_operator_token)):
    return {
        "status": "ready",
        **ai_router.status(),
        "memory": {"database": str(BASE_DIR / "signbridge.sqlite3")},
    }


@router.delete("/api/ai/history")
@limiter.limit("3/hour")
def clear_ai_history(request: Request, operator: str = Depends(require_role("admin"))):
    audit(request, operator, "ai_history_clear", "requested")
    deleted = memory_manager.clear_all()
    ai_router.cache.clear()
    return {"status": "success", "deleted_messages": deleted}


@router.post("/api/ai/chat")
@limiter.limit("60/minute")
async def ai_chat(request: Request, data: AIChatData, _: str = Depends(require_operator_token)):
    try:
        allow_external = settings_service.get_app_settings().get("allow_external_ai", False)
        result = await ai_service.chat(data, allow_external=allow_external)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        professional_loggers["errors"].exception("AI chat failed")
        raise HTTPException(status_code=502, detail="El asistente no está disponible en este momento.") from exc


@router.post("/api/ai/sign-phrase")
@limiter.limit("90/minute")
async def ai_sign_phrase(request: Request, data: AISignPhraseData, _: str = Depends(require_operator_token)):
    local_corrected = nlp_engine.correct_grammar(data.text.strip().upper())
    try:
        result = await ai_router.generate(
            user_text=data.text,
            profile="sign_correction",
            provider=data.provider,
            model=data.model,
            session_id=data.session_id,
            context=data.context,
            use_cache=data.use_cache,
            allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
        )
        return {
            "original": data.text,
            "corrected": result["text"],
            "local_corrected": local_corrected,
            **result,
        }
    except Exception as exc:
        professional_loggers["errors"].warning("AI sign correction fallback: %s", type(exc).__name__)
        return {
            "original": data.text,
            "corrected": local_corrected,
            "local_corrected": local_corrected,
            "provider": "offline",
            "model": "local-rules",
            "fallback_error": "El proveedor no está disponible; se utilizó el modo local.",
        }


@router.post("/api/ai/sign-buffer")
@limiter.limit("180/minute")
async def ai_sign_buffer(request: Request, data: SignBufferData, _: str = Depends(require_operator_token)):
    state = sign_context_manager.add_detection(data.session_id, data.text, data.confidence)
    should_flush = sign_context_manager.should_flush(data.session_id)
    if not should_flush:
        return {**state, "ready": False}

    phrase = sign_context_manager.flush(data.session_id)
    result = await ai_router.generate(
        user_text=phrase,
        profile="sign_correction",
        provider="auto",
        session_id=data.session_id,
        use_cache=True,
        allow_external=settings_service.get_app_settings().get("allow_external_ai", False),
    )
    return {"ready": True, "phrase": phrase, "corrected": result["text"], **result}
