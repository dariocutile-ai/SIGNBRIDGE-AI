"""Autenticación del operador."""

from backend.security.auth import login_operator
from datetime import datetime
from fastapi import APIRouter
from fastapi import Depends
from fastapi import Request
from backend.core.runtime import OPERATOR_HASHES, create_access_token, limiter, require_operator_token

router = APIRouter()


@router.post("/auth/token")
@router.post("/api/auth/token")
@limiter.limit("10/minute")
async def login_for_access_token(request: Request):
    return await login_operator(request, OPERATOR_HASHES, create_access_token)


@router.get("/auth/me")
@router.get("/api/auth/me")
def auth_me(operator: str = Depends(require_operator_token)):
    return {
        "operator": operator,
        "last_session": datetime.now().isoformat(timespec="seconds"),
        "role": "Operador",
    }
