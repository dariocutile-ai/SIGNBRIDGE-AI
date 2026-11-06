import base64
import hashlib
import hmac
import json
import os
import zlib
from typing import Any

from cryptography.fernet import Fernet, InvalidToken


class SequenceEncryptionError(RuntimeError):
    """Raised when encrypted sign-sequence storage is unavailable or invalid."""


def _sequence_fernet() -> tuple[Fernet, bytes]:
    key = os.getenv("SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY", "").strip()
    if not key:
        raise SequenceEncryptionError(
            "SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY must be configured before storing sign sequences."
        )
    try:
        key_bytes = base64.urlsafe_b64decode(key.encode("ascii"))
        fernet = Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise SequenceEncryptionError("SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY is invalid.") from exc
    if len(key_bytes) != 32:
        raise SequenceEncryptionError("SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY must encode 32 random bytes.")
    return fernet, key_bytes


def encrypt_sequence_payload(payload: dict[str, Any]) -> bytes:
    fernet, _ = _sequence_fernet()
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    return fernet.encrypt(zlib.compress(raw, level=6))


def decrypt_sequence_payload(encrypted_payload: bytes) -> dict[str, Any]:
    fernet, _ = _sequence_fernet()
    try:
        raw = zlib.decompress(fernet.decrypt(bytes(encrypted_payload)))
        payload = json.loads(raw.decode("utf-8"))
    except (InvalidToken, zlib.error, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise SequenceEncryptionError("A stored sign sequence could not be decrypted safely.") from exc
    if not isinstance(payload, dict):
        raise SequenceEncryptionError("A stored sign sequence has an invalid payload.")
    return payload


def participant_digest(participant_code: str) -> str:
    _, key_bytes = _sequence_fernet()
    digest_key = hashlib.sha256(key_bytes + b"signbridge-participant-hmac-v1").digest()
    normalized = participant_code.strip().upper().encode("utf-8")
    return hmac.new(digest_key, normalized, hashlib.sha256).hexdigest()
