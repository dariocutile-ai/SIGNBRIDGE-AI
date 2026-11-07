"""Consulta de la bitácora de auditoría (solo administradores)."""
from fastapi import APIRouter, Depends, Query

from backend.api.schemas import AuditResponse
from backend.core.runtime import require_role, sqlite_store

router = APIRouter()


@router.get("/api/audit", response_model=AuditResponse)
def list_audit_log(
    limit: int = Query(default=100, ge=1, le=500),
    action: str | None = Query(default=None, max_length=64),
    _: str = Depends(require_role("admin")),
):
    return {"schema_version": sqlite_store.schema_version(), "entries": sqlite_store.get_audit_log(limit, action)}
