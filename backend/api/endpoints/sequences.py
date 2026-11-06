"""Secuencias dinámicas de señas (captura, modelo y predicción)."""

import re
from backend.ai.sequence_model import SequenceModelError
from backend.security.sequence_crypto import SequenceEncryptionError
from backend.security.sequence_crypto import encrypt_sequence_payload
from backend.security.sequence_crypto import participant_digest
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from uuid import uuid4
from backend.api.schemas import SignSequenceData, SignSequencePredictionData
from backend.core.runtime import (
    limiter,
    logger,
    require_operator_token,
    sequence_model,
    sqlite_store,
    validate_holistic_sequence,
)

from backend.core.runtime import audit, require_role

router = APIRouter()


@router.post("/api/sign-sequences")
@limiter.limit("6/minute")
def capture_sign_sequence(
    request: Request,
    data: SignSequenceData,
    _: str = Depends(require_operator_token),
):
    if not data.consent_to_store:
        raise HTTPException(
            status_code=400,
            detail="Se requiere consentimiento para guardar landmarks de manos, rostro y postura.",
        )

    label = data.label.strip().upper()
    if not re.fullmatch(r"[\w -]{1,80}", label, flags=re.UNICODE):
        raise HTTPException(status_code=422, detail="La etiqueta de la seña no es válida.")

    frames = data.frames
    frame_count = len(frames)
    duration_ms, quality = validate_holistic_sequence(frames)

    try:
        signer_hash = participant_digest(data.participant_code)
        sequence_model.assert_participant_split(signer_hash, data.dataset_split)
        encrypted_payload = encrypt_sequence_payload(
            {
                "feature_version": "mediapipe-holistic-v1",
                "dataset_split": data.dataset_split,
                "frames": [frame.model_dump(mode="json") for frame in frames],
            }
        )
        sequence_id = str(uuid4())
        sqlite_store.record_sign_sequence(
            sequence_id=sequence_id,
            label=label,
            participant_hash=signer_hash,
            frame_count=frame_count,
            duration_ms=duration_ms,
            feature_version="mediapipe-holistic-v1",
            encrypted_payload=encrypted_payload,
        )
    except SequenceEncryptionError as exc:
        logger.error("Encrypted sign-sequence storage is not configured: %s", exc)
        raise HTTPException(status_code=503, detail="El almacenamiento cifrado de secuencias no está configurado.") from exc
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Sign sequence capture failed")
        raise HTTPException(status_code=500, detail="No se pudo guardar la grabación.") from exc

    return {
        "status": "success",
        "sequence_id": sequence_id,
        "label": label,
        "frames": frame_count,
        "duration_ms": duration_ms,
        "quality": {key: round(value, 3) for key, value in quality.items()},
        "encrypted": True,
    }


@router.get("/api/sign-sequences/summary")
def sign_sequence_summary(_: str = Depends(require_operator_token)):
    return sequence_model.dataset_summary()


@router.get("/api/sign-sequences")
@limiter.limit("60/minute")
def list_sign_sequences(request: Request, _: str = Depends(require_operator_token)):
    return {"sequences": sqlite_store.get_sign_sequence_records(limit=100)}


@router.get("/api/sign-sequences/model")
def sign_sequence_model_status(_: str = Depends(require_operator_token)):
    return sequence_model.status()


@router.post("/api/sign-sequences/model/rollback")
@limiter.limit("5/hour")
def rollback_sign_sequence_model(request: Request, operator: str = Depends(require_role("admin"))):
    audit(request, operator, "sequence_model_rollback", "requested")
    try:
        return sequence_model.rollback()
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic-sign model rollback failed.")
        raise HTTPException(status_code=500, detail="No se pudo restaurar la versi\u00f3n anterior del modelo din\u00e1mico.") from exc


@router.post("/api/sign-sequences/train")
@limiter.limit("1/hour")
def train_sign_sequence_model(request: Request, operator: str = Depends(require_role("admin"))):
    audit(request, operator, "sequence_model_train", "requested")
    try:
        return sequence_model.train()
    except (SequenceModelError, SequenceEncryptionError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic sign model training failed.")
        raise HTTPException(status_code=500, detail="No se pudo entrenar el modelo dinámico.") from exc


@router.post("/api/sign-sequences/predict")
@limiter.limit("60/minute")
def predict_sign_sequence(request: Request, data: SignSequencePredictionData, _: str = Depends(require_operator_token)):
    validate_holistic_sequence(data.frames)
    try:
        frames = [frame.model_dump(mode="json") for frame in data.frames]
        return sequence_model.predict(frames)
    except SequenceModelError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Dynamic sign prediction failed.")
        raise HTTPException(status_code=500, detail="No se pudo reconocer la seña dinámica.") from exc


@router.delete("/api/sign-sequences/{sequence_id}")
@limiter.limit("20/minute")
def delete_sign_sequence(request: Request, sequence_id: str, operator: str = Depends(require_role("admin"))):
    audit(request, operator, "sequence_delete", "requested", target=sequence_id)
    try:
        from uuid import UUID

        normalized_id = str(UUID(sequence_id))
    except ValueError:
        raise HTTPException(status_code=422, detail="El identificador de grabación no es válido.") from None
    if not sequence_model.delete_sequence(normalized_id):
        raise HTTPException(status_code=404, detail="No se encontró esa grabación.")
    return {"status": "success", "deleted": True, "model_invalidated": True}
