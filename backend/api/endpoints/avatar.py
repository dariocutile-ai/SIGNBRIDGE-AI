"""Biblioteca de clips del avatar intérprete (señas grabadas, borrador o validadas por una persona)."""
import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request

from backend.api.schemas import AvatarClipData, AvatarClipList, AvatarClipValidation
from backend.core.runtime import audit, limiter, require_operator_token, require_role, sqlite_store

router = APIRouter()

MAX_PAYLOAD_BYTES = 400_000


@router.get("/api/avatar/clips", response_model=AvatarClipList)
def list_avatar_clips(_: str = Depends(require_operator_token)):
    return {"clips": sqlite_store.list_avatar_clips()}


@router.post("/api/avatar/clips", status_code=201)
@limiter.limit("30/hour")
def create_avatar_clip(request: Request, data: AvatarClipData, operator: str = Depends(require_role("operator"))):
    if not data.consent_to_store:
        raise HTTPException(status_code=422, detail="Se requiere el consentimiento de la persona que firma para guardar la seña.")
    keys = [key.model_dump() for key in data.keys]
    if len(json.dumps(keys, separators=(",", ":"))) > MAX_PAYLOAD_BYTES:
        raise HTTPException(status_code=413, detail="La seña grabada es demasiado grande.")
    clip_id = str(uuid4())
    sqlite_store.add_avatar_clip(
        clip_id,
        data.gloss,
        data.label,
        keys,
        duration=data.duration,
        fps=data.fps,
        signer_code=data.signer_code,
        created_by=operator,
    )
    audit(request, operator, "avatar_clip_create", "ok", target=data.gloss, clip_id=clip_id, frames=len(keys))
    return {"id": clip_id, "status": "draft"}


@router.post("/api/avatar/clips/{clip_id}/validate")
@limiter.limit("60/hour")
def validate_avatar_clip(request: Request, clip_id: UUID, data: AvatarClipValidation, operator: str = Depends(require_role("admin"))):
    if not sqlite_store.validate_avatar_clip(str(clip_id), data.validated_by.strip(), data.note):
        raise HTTPException(status_code=404, detail="No existe esa seña.")
    audit(request, operator, "avatar_clip_validate", "ok", target=str(clip_id), validated_by=data.validated_by.strip())
    return {"id": str(clip_id), "status": "validated"}


@router.delete("/api/avatar/clips/{clip_id}")
@limiter.limit("60/hour")
def delete_avatar_clip(request: Request, clip_id: UUID, operator: str = Depends(require_role("admin"))):
    if not sqlite_store.delete_avatar_clip(str(clip_id)):
        raise HTTPException(status_code=404, detail="No existe esa seña.")
    audit(request, operator, "avatar_clip_delete", "ok", target=str(clip_id))
    return {"id": str(clip_id), "deleted": True}
