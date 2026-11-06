"""Autenticación del operador."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request

from backend.core.runtime import (
    OPERATOR_HASHES,
    audit,
    create_access_token,
    get_operator_role,
    limiter,
    require_operator_token,
)
from backend.security.auth import login_operator

router = APIRouter()


@router.post("/auth/token")
@router.post("/api/auth/token")
@limiter.limit("10/minute")
async def login_for_access_token(request: Request):
    try:
        result = await login_operator(request, OPERATOR_HASHES, create_access_token)
    except HTTPException as exc:
        if exc.status_code in (401, 429):
            # Solo se registra el estado; nunca el usuario escrito ni la contraseña.
            audit(request, "desconocido", "login", "failed" if exc.status_code == 401 else "throttled")
        raise
    operator = result.get("operator") if isinstance(result, dict) else None
    if isinstance(operator, str):
        audit(request, operator, "login", "ok")
    return result


@router.get("/auth/me")
@router.get("/api/auth/me")
def auth_me(operator: str = Depends(require_operator_token)):
    return {
        "operator": operator,
        "last_session": datetime.now().isoformat(timespec="seconds"),
        "role": get_operator_role(operator),
    }
