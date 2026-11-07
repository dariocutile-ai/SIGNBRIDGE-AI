import json
import threading
import time
from collections import defaultdict, deque
from collections.abc import Iterable

from fastapi import HTTPException, Request
from passlib.context import CryptContext

PASSWORD_CONTEXT = CryptContext(schemes=["bcrypt"], deprecated="auto")


def load_operator_hashes(raw_value: str | None) -> dict[str, str]:
    """Load bcrypt password hashes from SIGNBRIDGE_OPERATOR_HASHES JSON."""
    if not raw_value or not raw_value.strip():
        raise RuntimeError(
            "SIGNBRIDGE_OPERATOR_HASHES is required. Configure at least one operator with a bcrypt hash."
        )

    try:
        value = json.loads(raw_value)
    except json.JSONDecodeError as exc:
        raise RuntimeError("SIGNBRIDGE_OPERATOR_HASHES must be a JSON object of usernames and bcrypt hashes.") from exc

    if not isinstance(value, dict) or not value:
        raise RuntimeError("SIGNBRIDGE_OPERATOR_HASHES must contain at least one operator.")

    hashes: dict[str, str] = {}
    for username, password_hash in value.items():
        if (
            not isinstance(username, str)
            or not username.strip()
            or len(username) > 64
            or not isinstance(password_hash, str)
            or not password_hash.startswith(("$2a$", "$2b$", "$2y$"))
        ):
            raise RuntimeError("Each operator must have a username and a valid bcrypt hash.")
        hashes[username.strip()] = password_hash

    return hashes


def load_jwt_secret(raw_value: str | None) -> str:
    secret = (raw_value or "").strip()
    if len(secret.encode("utf-8")) < 32 or secret.upper().startswith(("REPLACE_", "CHANGE_ME", "TODO")):
        raise RuntimeError("JWT_SECRET_KEY must be configured with at least 32 bytes of random data.")
    return secret


def verify_password(plain_password: str, stored_password: str) -> bool:
    try:
        return PASSWORD_CONTEXT.verify(plain_password, stored_password)
    except (ValueError, TypeError):
        return False


class LoginAttemptGuard:
    """Process-local login throttling that remains active if SlowAPI is unavailable."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 60) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, keys: Iterable[str]) -> None:
        now = time.monotonic()
        with self._lock:
            for key in keys:
                attempts = self._failures[key]
                while attempts and now - attempts[0] >= self.window_seconds:
                    attempts.popleft()
                if len(attempts) >= self.max_attempts:
                    raise HTTPException(status_code=429, detail="Demasiados intentos. Espera un minuto y vuelve a intentarlo.")

    def failed(self, keys: Iterable[str]) -> None:
        now = time.monotonic()
        with self._lock:
            for key in keys:
                attempts = self._failures[key]
                while attempts and now - attempts[0] >= self.window_seconds:
                    attempts.popleft()
                attempts.append(now)

    def succeeded(self, keys: Iterable[str]) -> None:
        with self._lock:
            for key in keys:
                self._failures.pop(key, None)


login_attempt_guard = LoginAttemptGuard()


async def login_operator(request: Request, operator_hashes: dict[str, str], create_access_token):
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > 8192:
        raise HTTPException(status_code=413, detail="La solicitud de inicio de sesión es demasiado grande.")

    try:
        body_buffer = bytearray()
        async for chunk in request.stream():
            body_buffer.extend(chunk)
            if len(body_buffer) > 8192:
                raise HTTPException(status_code=413, detail="La solicitud de inicio de sesión es demasiado grande.")
        body = bytes(body_buffer)
        content_type = request.headers.get("content-type", "").lower()
        if "application/json" in content_type:
            payload = json.loads(body or b"{}")
        else:
            from urllib.parse import parse_qs

            payload = {key: values[0] for key, values in parse_qs(body.decode("utf-8", errors="strict"), max_num_fields=4).items() if values}
    except HTTPException:
        raise
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=400, detail="Solicitud de inicio de sesión no válida.") from None

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Solicitud de inicio de sesión no válida.")

    username = payload.get("username")
    password = payload.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        raise HTTPException(status_code=401, detail="Credenciales incorrectas.")
    username = username.strip()
    if not username or len(username) > 64 or not password or len(password.encode("utf-8")) > 72:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas.")

    client_host = request.client.host if request.client else "unknown"
    throttle_keys = (f"ip:{client_host}", f"operator:{username.casefold()}")
    login_attempt_guard.check(throttle_keys)

    stored_hash = operator_hashes.get(username)
    if not stored_hash or not verify_password(password, stored_hash):
        login_attempt_guard.failed(throttle_keys)
        raise HTTPException(status_code=401, detail="Credenciales incorrectas.")

    login_attempt_guard.succeeded(throttle_keys)
    return {
        "access_token": create_access_token({"sub": username}),
        "token_type": "bearer",
        "operator": username,
    }


def require_request_operator(request: Request) -> str:
    authorization = request.headers.get("authorization", "")
    token = authorization.split(" ", 1)[1].strip() if authorization.lower().startswith("bearer ") else ""
    decoder = getattr(request.app.state, "decode_operator_token", None)
    operator = decoder(token) if decoder else None
    if operator:
        return operator
    raise HTTPException(status_code=401, detail="Token de operador inválido o expirado.")


def get_websocket_token(websocket) -> tuple[str | None, str | None]:
    """Extract bearer token exclusively from the WebSocket subprotocol.

    The query-parameter fallback was removed (I-03) because query params
    are logged by proxies and browser history, leaking credentials.
    All current clients already use the ``signbridge.jwt`` subprotocol.
    """
    subprotocols = websocket.scope.get("subprotocols", [])
    if len(subprotocols) >= 2 and subprotocols[0] == "signbridge.jwt":
        return subprotocols[1], "signbridge.jwt"
    return None, None
