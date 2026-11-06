"""Modelos Pydantic de entrada de la API."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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
