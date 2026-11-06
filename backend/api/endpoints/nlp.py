"""Corrección gramatical de frases."""

from fastapi import APIRouter
from fastapi import Depends
from backend.api.schemas import TextData
from backend.core.runtime import nlp_engine, require_operator_token

router = APIRouter()


@router.post("/nlp/correct")
@router.post("/api/nlp/correct")
def correct_grammar(data: TextData, _: str = Depends(require_operator_token)):
    original = data.text.strip().upper()
    return {
        "original": data.text,
        "corrected": nlp_engine.correct_grammar(original),
        "smart_reply": nlp_engine.get_smart_reply(original),
    }
