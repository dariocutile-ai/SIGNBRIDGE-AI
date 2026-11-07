"""Exporta el modelo activo (scikit-learn + escalador) a ONNX para ejecutarlo en el navegador.

Con el modelo en el navegador, el reconocimiento no envía landmarks al servidor, tiene menos latencia y
funciona sin conexión. El archivo ONNX incluye el escalador, así que el navegador solo entrega los
landmarks tal cual. Solo se exportan modelos de scikit-learn con `predict_proba`.
"""
import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

CONFIDENCE_THRESHOLD = 0.4  # mismo umbral que SignPredictor.predict
MIN_NONZERO_VALUES = 10  # mismo mínimo de valores no nulos que SignPredictor.predict
MAX_ONNX_MB = 64


class OnnxExportError(RuntimeError):
    """El modelo activo no se puede exportar (p. ej. es de TensorFlow o no existe)."""


@dataclass
class BrowserModelInfo:
    sha256: str
    size_bytes: int
    features: int
    classes: list[str]
    algorithm: str
    source_sha256: str
    generated_at: str
    confidence_threshold: float = CONFIDENCE_THRESHOLD
    min_nonzero_values: int = MIN_NONZERO_VALUES

    def to_dict(self) -> dict[str, Any]:
        return self.__dict__.copy()


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def export_model_to_onnx(model: Any, scaler: Any | None, features: int, out_dir: Path, *, source_sha256: str, algorithm: str) -> BrowserModelInfo:
    """Convierte (escalador → modelo) a `sign_model.onnx` y escribe `sign_model.json` junto a él."""
    if not hasattr(model, "predict_proba") or not hasattr(model, "classes_"):
        raise OnnxExportError("El modelo activo no es de scikit-learn con probabilidades; no se puede exportar a ONNX.")
    try:
        from skl2onnx import convert_sklearn
        from skl2onnx.common.data_types import FloatTensorType
        from sklearn.pipeline import Pipeline
    except ImportError as exc:  # pragma: no cover - dependencia opcional
        raise OnnxExportError("Falta instalar skl2onnx para exportar el modelo.") from exc

    steps = ([("scaler", scaler)] if scaler is not None else []) + [("model", model)]
    pipeline = Pipeline(steps)
    onnx_model = convert_sklearn(
        pipeline,
        initial_types=[("landmarks", FloatTensorType([None, features]))],
        options={id(model): {"zipmap": False}},
        target_opset={"": 17, "ai.onnx.ml": 3},
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = out_dir / "sign_model.onnx"
    onnx_path.write_bytes(onnx_model.SerializeToString())
    size_mb = onnx_path.stat().st_size / (1024 * 1024)
    if size_mb > MAX_ONNX_MB:
        onnx_path.unlink()
        raise OnnxExportError(f"El modelo exportado pesa {size_mb:.0f} MB (máximo {MAX_ONNX_MB} MB).")

    info = BrowserModelInfo(
        sha256=_sha256(onnx_path),
        size_bytes=onnx_path.stat().st_size,
        features=int(features),
        classes=[str(c) for c in model.classes_],
        algorithm=algorithm,
        source_sha256=source_sha256,
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
    )
    (out_dir / "sign_model.json").write_text(json.dumps(info.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
    return info


def read_browser_model_info(out_dir: Path) -> BrowserModelInfo | None:
    info_path, onnx_path = out_dir / "sign_model.json", out_dir / "sign_model.onnx"
    if not info_path.is_file() or not onnx_path.is_file():
        return None
    try:
        data = json.loads(info_path.read_text(encoding="utf-8"))
        return BrowserModelInfo(**data)
    except (OSError, ValueError, TypeError):
        return None


def verify_equivalence(model: Any, scaler: Any | None, onnx_path: Path, samples: np.ndarray, *, atol: float = 1e-4) -> dict[str, Any]:
    """Compara scikit-learn y ONNX sobre `samples`: acuerdo de etiquetas y diferencia máxima de probabilidad."""
    import onnxruntime as ort

    samples = np.asarray(samples, dtype=np.float32)
    expected_input = scaler.transform(samples) if scaler is not None else samples
    expected = np.asarray(model.predict_proba(expected_input), dtype=np.float32)

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    outputs = session.run(None, {session.get_inputs()[0].name: samples})
    probabilities = next(np.asarray(o, dtype=np.float32) for o in outputs if np.asarray(o).ndim == 2 and np.asarray(o).dtype != object)

    agreement = float(np.mean(np.argmax(expected, axis=1) == np.argmax(probabilities, axis=1)))
    max_diff = float(np.max(np.abs(expected - probabilities)))
    return {"samples": int(len(samples)), "label_agreement": agreement, "max_probability_diff": max_diff, "ok": agreement == 1.0 and max_diff <= atol}
