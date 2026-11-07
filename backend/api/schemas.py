"""Modelos Pydantic de entrada de la API."""

import math
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LandmarksData(BaseModel):
    landmarks: list[float] = Field(min_length=63, max_length=126)


class CaptureData(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    landmarks: list[float] = Field(min_length=63, max_length=126)


class HolisticSequenceFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timestamp_ms: int = Field(ge=0, le=8000)
    hands: list[float] = Field(min_length=126, max_length=126)
    pose: list[float] = Field(min_length=99, max_length=99)
    face: list[float] = Field(min_length=1434, max_length=1434)
    face_blendshapes: list[float] = Field(min_length=52, max_length=52)
    hand_count: int = Field(ge=0, le=2)
    face_visible: bool
    pose_visible: bool
    blendshapes_visible: bool


class SignSequenceData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=80)
    participant_code: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    consent_to_store: bool = False
    dataset_split: Literal["development", "independent_test"] = "development"
    frames: list[HolisticSequenceFrame] = Field(min_length=12, max_length=120)


class SignSequencePredictionData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    frames: list[HolisticSequenceFrame] = Field(min_length=12, max_length=120)


class TextData(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class AIChatData(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    provider: str = Field(default="auto", pattern="^(auto|offline|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)
    session_id: str = Field(default="default", min_length=1, max_length=100)
    profile: str = Field(default="chat", max_length=40)
    context: str = Field(default="", max_length=8000)
    use_cache: bool = True


class AISignPhraseData(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    provider: str = Field(default="auto", pattern="^(auto|offline|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)
    session_id: str = Field(default="default", min_length=1, max_length=100)
    context: str = Field(default="", max_length=8000)
    use_cache: bool = True


class SignBufferData(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    session_id: str = Field(default="default", min_length=1, max_length=100)


class AvatarClipKey(BaseModel):
    model_config = ConfigDict(extra="forbid")

    t: float = Field(ge=0, le=12)
    # Rotaciones (euler, radianes) por hueso VRM normalizado.
    bones: dict[str, list[float]] = Field(default_factory=dict, max_length=64)
    expr: dict[str, float] = Field(default_factory=dict, max_length=12)

    @field_validator("bones")
    @classmethod
    def _valid_bones(cls, value):
        for name, euler in value.items():
            if not re.fullmatch(r"[a-z][A-Za-z]{2,40}", name):
                raise ValueError("Nombre de hueso no válido.")
            if len(euler) != 3 or any(not math.isfinite(v) or abs(v) > 7 for v in euler):
                raise ValueError("Rotación no válida.")
        return value

    @field_validator("expr")
    @classmethod
    def _valid_expr(cls, value):
        for name, amount in value.items():
            if not re.fullmatch(r"[a-z][A-Za-z]{1,24}", name) or not math.isfinite(amount) or not 0 <= amount <= 1:
                raise ValueError("Expresión no válida.")
        return value


class AvatarClipData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gloss: str = Field(pattern=r"^[A-Z0-9_]{1,40}$")
    label: str | None = Field(default=None, max_length=60)
    duration: float = Field(ge=0.3, le=12)
    fps: float = Field(ge=1, le=60)
    signer_code: str | None = Field(default=None, min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    consent_to_store: bool = False
    keys: list[AvatarClipKey] = Field(min_length=3, max_length=300)


class AvatarClipValidation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    validated_by: str = Field(min_length=3, max_length=80)
    note: str | None = Field(default=None, max_length=200)
