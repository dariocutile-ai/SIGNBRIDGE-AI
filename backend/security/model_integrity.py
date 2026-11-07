import hashlib
import hmac
import json
from collections.abc import Mapping
from pathlib import Path


def _hash_path(path: Path) -> str:
    digest = hashlib.sha256()
    if path.is_dir():
        for child in sorted(item for item in path.rglob("*") if item.is_file()):
            digest.update(str(child.relative_to(path)).encode("utf-8"))
            with child.open("rb") as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
    else:
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
    return digest.hexdigest()


def _signature(manifest: Mapping[str, str], key: str) -> str:
    payload = json.dumps(dict(sorted(manifest.items())), separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    return hmac.new(key.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def _valid_key(key: str | None) -> bool:
    return bool(
        key
        and len(key.encode("utf-8")) >= 32
        and not key.upper().startswith(("REPLACE_", "CHANGE_ME", "TODO"))
    )


def create_artifact_integrity(paths: Mapping[str, str | Path], key: str | None) -> dict:
    if not _valid_key(key):
        raise RuntimeError("SIGNBRIDGE_MODEL_INTEGRITY_KEY must contain at least 32 bytes of random data.")
    manifest = {name: _hash_path(Path(path)) for name, path in paths.items()}
    return {
        "algorithm": "HMAC-SHA256",
        "manifest": manifest,
        "signature": _signature(manifest, key),
    }


def verify_artifact_integrity(metadata: dict, paths: Mapping[str, str | Path], key: str | None) -> bool:
    if not _valid_key(key):
        return False
    integrity = metadata.get("artifact_integrity")
    if not isinstance(integrity, dict) or integrity.get("algorithm") != "HMAC-SHA256":
        return False
    manifest = integrity.get("manifest")
    signature = integrity.get("signature")
    if not isinstance(manifest, dict) or not isinstance(signature, str):
        return False
    if set(manifest) != set(paths):
        return False
    try:
        actual = {name: _hash_path(Path(path)) for name, path in paths.items()}
    except OSError:
        return False
    if actual != manifest:
        return False
    return hmac.compare_digest(_signature(manifest, key), signature)
