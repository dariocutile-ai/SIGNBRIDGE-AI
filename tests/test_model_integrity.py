import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from backend.security.model_integrity import create_artifact_integrity, verify_artifact_integrity
from predictor import SignPredictor


class ModelIntegrityTests(unittest.TestCase):
    def test_signature_verifies_external_key_and_rejects_modified_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            model = Path(directory) / "model.pkl"
            scaler = Path(directory) / "scaler.pkl"
            model.write_bytes(b"trusted model bytes")
            scaler.write_bytes(b"trusted scaler bytes")
            paths = {"model": model, "scaler": scaler}
            key = "separate-random-key-for-integrity-0123456789"
            metadata = {"artifact_integrity": create_artifact_integrity(paths, key)}

            self.assertTrue(verify_artifact_integrity(metadata, paths, key))
            self.assertFalse(verify_artifact_integrity(metadata, paths, "different-random-key-for-integrity-0123456789"))
            self.assertNotIn("key", metadata["artifact_integrity"])

            model.write_bytes(b"modified model bytes")
            self.assertFalse(verify_artifact_integrity(metadata, paths, key))

    def test_unsigned_legacy_artifacts_are_not_trusted(self):
        with tempfile.TemporaryDirectory() as directory:
            model = Path(directory) / "model.pkl"
            scaler = Path(directory) / "scaler.pkl"
            model.write_bytes(b"legacy model bytes")
            scaler.write_bytes(b"legacy scaler bytes")
            self.assertFalse(
                verify_artifact_integrity(
                    {"seguridad_firmas": {"modelo_sha256": "ignored"}},
                    {"model": model, "scaler": scaler},
                    "separate-random-key-for-integrity-0123456789",
                )
            )

    def test_predictor_refuses_unsigned_pickle_before_deserialization(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model = root / "legacy.pkl"
            scaler = root / "legacy-scaler.pkl"
            model.write_bytes(b"unsigned serialized artifact")
            scaler.write_bytes(b"unsigned scaler artifact")

            with patch("pickle.load") as deserialize:
                predictor = SignPredictor(
                    model_file=model,
                    scaler_file=scaler,
                    metadata_file=root / "missing.json",
                    tensorflow_model_file=root / "missing.keras",
                    integrity_key="independent-random-key-for-integrity-0123456789",
                )

            self.assertFalse(predictor.is_ready())
            deserialize.assert_not_called()


if __name__ == "__main__":
    unittest.main()
