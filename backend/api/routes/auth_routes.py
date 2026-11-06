from fastapi import APIRouter, Depends, Request

from backend.security.auth import login_operator, require_request_operator

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/token")
async def login_for_access_token(request: Request):
    return await login_operator(
        request,
        request.app.state.operator_hashes,
        request.app.state.create_access_token,
    )


@router.get("/me")
def auth_me(operator: str = Depends(require_request_operator)):
    return {
        "operator": operator,
        "role": "Operador",
    }

