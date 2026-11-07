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


# ---------------------------------------------------------------- modelos de respuesta
# Declararlos hace que OpenAPI describa las respuestas y que el frontend genere sus tipos desde ellas.
class AvatarClipOut(BaseModel):
    id: str
    gloss: str
    label: str | None = None
    status: Literal["draft", "validated"]
    duration: float
    fps: float
    frames: int
    signer_code: str | None = None
    created_by: str
    created_at: str
    validated_by: str | None = None
    validated_at: str | None = None
    validation_note: str | None = None
    keys: list[AvatarClipKey]


class AvatarClipList(BaseModel):
    clips: list[AvatarClipOut]


class TrainingMetricsOut(BaseModel):
    processed_samples: int | None = None
    classes: list[str] | None = None
    accuracy_percent: float | None = None
    evaluation_status: str | None = None
    evaluation_method: str | None = None


class TrainingJobOut(BaseModel):
    id: str
    algorithm: str
    status: Literal["queued", "running", "succeeded", "failed"]
    requested_by: str
    created_at: str
    started_at: str | None = None
    finished_at: str | None = None
    duration_s: float | None = None
    message: str
    metrics: TrainingMetricsOut | None = None


class TrainingJobList(BaseModel):
    jobs: list[TrainingJobOut]
    active: TrainingJobOut | None = None


class TrainingRunOut(BaseModel):
    id: str
    algorithm: str
    status: str
    requested_by: str | None = None
    created_at: str
    started_at: str | None = None
    finished_at: str | None = None
    duration_s: float | None = None
    samples: int | None = None
    classes: int | None = None
    accuracy: float | None = None
    evaluation_status: str | None = None
    evaluation_method: str | None = None
    message: str | None = None


class TrainingRunList(BaseModel):
    runs: list[TrainingRunOut]


class AuditEntryOut(BaseModel):
    id: int
    created_at: str
    actor: str
    role: str | None = None
    action: str
    outcome: str
    target: str | None = None
    ip: str | None = None
    detail: str | None = None


class AuditResponse(BaseModel):
    schema_version: int
    entries: list[AuditEntryOut]


class PredictionRecord(BaseModel):
    """Resultado de una predicción hecha en el navegador (sin landmarks): solo etiqueta, confianza y tiempo."""

    model_config = ConfigDict(extra="forbid")

    prediction: str | None = Field(default=None, max_length=80)
    probability: float = Field(ge=0, le=1)
    inference_ms: float = Field(ge=0, le=5000)


class BrowserModelInfoOut(BaseModel):
    sha256: str
    size_bytes: int
    features: int
    classes: list[str]
    algorithm: str
    source_sha256: str
    generated_at: str
    confidence_threshold: float
    min_nonzero_values: int


class BrowserModelStatus(BaseModel):
    available: bool
    reason: str | None = None
    info: BrowserModelInfoOut | None = None
