from urllib.parse import parse_qs

from fastapi import APIRouter, HTTPException, Request

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/token")
async def login_for_access_token(request: Request):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        payload = await request.json()
    else:
        parsed = parse_qs((await request.body()).decode("utf-8"))
        payload = {key: values[0] for key, values in parsed.items()}

    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", "")).strip()
    operator = request.app.state.authenticate_operator(username, password)
    if not operator:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas")

    return {
        "access_token": request.app.state.create_access_token({"sub": operator}),
        "token_type": "bearer",
        "operator": operator,
    }


@router.get("/me")
def auth_me(request: Request):
    return {
        "operator": request.app.state.current_operator,
        "role": "Operador",
    }

