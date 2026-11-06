import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from backend.ai.sequence_model import (
    FEATURE_VERSION,
    MODEL_FEATURE_VERSION,
    SequenceModelError,
    SignSequenceModel,
)
from backend.security.model_integrity import create_artifact_integrity
from backend.security.sequence_crypto import (
    decrypt_sequence_payload,
    encrypt_sequence_payload,
    participant_digest,
)


class FakeSequenceStore:
    def __init__(self, sequence_ids, records=None, participant_payloads=None):
        self.sequence_ids = sequence_ids
        self.records = records or []
        self.participant_payloads = participant_payloads or []

    def get_sign_sequence_ids(self, _feature_version):
        return self.sequence_ids

    def get_sign_sequence_summary(self):
        return {"sequences": len(self.sequence_ids)}

    def get_sign_sequences_for_training(self):
        return self.records

    def get_sign_sequence_payloads_for_participant(self, _participant_hash):
        return self.participant_payloads


class FakeKerasModels:
    def load_model(self, path, safe_mode=True):
        if safe_mode is not True:
            raise AssertionError("Models must be loaded in safe mode.")
        return {"loaded_from": str(path)}


class SequenceModelLifecycleTests(unittest.TestCase):
    def _write_signed_version(self, model_path, info_path, key, *, fingerprint, trained_at):
        model_path.parent.mkdir(parents=True, exist_ok=True)
        model_path.write_bytes(f"model:{trained_at}".encode("utf-8"))
        metadata = {
            "feature_version": FEATURE_VERSION,
            "model_feature_version": MODEL_FEATURE_VERSION,
            "dataset_fingerprint": fingerprint,
            "trained_at": trained_at,
            "classes": ["AYUDA", "HOLA"],
            "evaluation": {"macro_f1": 0.9},
        }
        metadata["artifact_integrity"] = create_artifact_integrity(
            {"model": model_path},
            key,
        )
        info_path.write_text(json.dumps(metadata), encoding="utf-8")
        return metadata

    def test_approved_model_remains_available_when_new_sequences_arrive(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model_path = root / "dynamic.keras"
            info_path = root / "dynamic.info.json"
            key = "test-sequence-model-integrity-key-0123456789"
            old_fingerprint = SignSequenceModel._dataset_fingerprint(["old-sequence"])
            self._write_signed_version(
                model_path,
                info_path,
                key,
                fingerprint=old_fingerprint,
                trained_at="previous-approved-model",
            )
            model = SignSequenceModel(
                FakeSequenceStore(["old-sequence", "new-sequence"]),
                model_path,
                key,
            )

            with patch.object(SignSequenceModel, "_keras", return_value=(None, SimpleNamespace(models=FakeKerasModels()))):
                status = model.status()

            self.assertTrue(status["model_ready"])
            self.assertTrue(status["dataset_outdated"])

    def test_rollback_restores_only_a_signed_compatible_version(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model_path = root / "dynamic.keras"
            info_path = root / "dynamic.info.json"
            key = "test-sequence-model-integrity-key-0123456789"
            self._write_signed_version(
                model_path,
                info_path,
                key,
                fingerprint="current-fingerprint",
                trained_at="current-model",
            )
            previous_id = "20261017T120000000000Z"
            previous_model = root / "models_history" / "sign_sequences" / previous_id / model_path.name
            previous_info = previous_model.with_name(info_path.name)
            self._write_signed_version(
                previous_model,
                previous_info,
                key,
                fingerprint="previous-fingerprint",
                trained_at="previous-model",
            )
            model = SignSequenceModel(FakeSequenceStore(["new-sequence"]), model_path, key)

            with patch.object(SignSequenceModel, "_keras", return_value=(None, SimpleNamespace(models=FakeKerasModels()))):
                result = model.rollback(previous_id)

            self.assertEqual(result["status"], "success")
            self.assertEqual(result["version_id"], previous_id)
            self.assertEqual(model_path.read_bytes(), previous_model.read_bytes())
            self.assertEqual(json.loads(info_path.read_text(encoding="utf-8"))["trained_at"], "previous-model")
            self.assertEqual(len(model._rollback_versions_locked()), 2)

    def test_sequence_payload_is_encrypted_and_participant_code_is_hashed(self):
        from cryptography.fernet import Fernet

        encryption_key = Fernet.generate_key().decode("ascii")
        payload = {"feature_version": FEATURE_VERSION, "frames": [{"hands": [0.0, 1.0]}]}
        with patch.dict(os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}):
            encrypted = encrypt_sequence_payload(payload)
            digest = participant_digest("Anon_42")
            normalized_digest = participant_digest("anon_42")
            decrypted = decrypt_sequence_payload(encrypted)

        self.assertNotIn(b"Anon_42", encrypted)
        self.assertEqual(digest, normalized_digest)
        self.assertEqual(decrypted, payload)

    def test_training_refuses_to_promote_without_an_independent_test_cohort(self):
        from cryptography.fernet import Fernet

        encryption_key = Fernet.generate_key().decode("ascii")
        model_key = "independent-random-model-integrity-key-0123456789"
        participant_hash = "test-development-participant-hash"
        frames = [
            {
                "hands": [0.0] * 126,
                "pose": [0.0] * 99,
                "face_blendshapes": [0.0] * 52,
                "hand_count": 1,
                "pose_visible": True,
                "face_visible": True,
                "blendshapes_visible": True,
            }
            for _ in range(12)
        ]
        with patch.dict(os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}):
            encrypted = encrypt_sequence_payload({
                "feature_version": FEATURE_VERSION,
                "dataset_split": "development",
                "frames": frames,
            })
            store = FakeSequenceStore(
                ["development-only"],
                records=[{
                    "id": "development-only",
                    "label": "HOLA",
                    "participant_hash": participant_hash,
                    "feature_version": FEATURE_VERSION,
                    "encrypted_payload": encrypted,
                }],
            )
            model = SignSequenceModel(store, Path(tempfile.gettempdir()) / "unused-dynamic.keras", model_key)
            with patch.object(SignSequenceModel, "_keras", side_effect=AssertionError("training must not start")):
                with self.assertRaisesRegex(SequenceModelError, "cohorte de prueba independiente"):
                    model.train()

        self.assertFalse(model.model_path.exists())

    def test_participant_cannot_be_assigned_to_both_dataset_splits(self):
        from cryptography.fernet import Fernet

        encryption_key = Fernet.generate_key().decode("ascii")
        payload = {"feature_version": FEATURE_VERSION, "dataset_split": "development", "frames": []}
        with patch.dict(os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}):
            encrypted = encrypt_sequence_payload(payload)
            model = SignSequenceModel(
                FakeSequenceStore(["existing"], participant_payloads=[encrypted]),
                Path(tempfile.gettempdir()) / "unused-dynamic.keras",
                "independent-random-model-integrity-key-0123456789",
            )
            model.assert_participant_split("participant-hash", "development")
            with self.assertRaisesRegex(SequenceModelError, "mismo grupo de evaluación"):
                model.assert_participant_split("participant-hash", "independent_test")

    def test_successful_candidate_fits_only_development_and_scores_independent_test(self):
        from cryptography.fernet import Fernet

        class FakeModel:
            def __init__(self):
                self.fit_sizes = []

            def fit(self, features, labels, **_kwargs):
                self.fit_sizes.append(len(features))

            def predict(self, features, verbose=0):
                class_ids = np.clip(np.rint(features[:, 0, 0]), 0, 1).astype(int)
                probabilities = np.full((len(features), 2), 0.005, dtype=np.float32)
                probabilities[np.arange(len(features)), class_ids] = 0.99
                return probabilities

            def save(self, path):
                Path(path).write_bytes(b"synthetic-test-model")

        class FakeCallbacks:
            @staticmethod
            def EarlyStopping(**_kwargs):
                return None

        class FakeBackend:
            @staticmethod
            def clear_session():
                return None

        class FakeUtils:
            @staticmethod
            def set_random_seed(_seed):
                return None

        encryption_key = Fernet.generate_key().decode("ascii")
        records = []
        sequence_ids = []
        model_key = "independent-random-model-integrity-key-0123456789"
        for split in ("development", "independent_test"):
            for participant_index in range(3):
                participant_hash = f"{split}-participant-{participant_index}"
                for label_index, label in enumerate(("AYUDA", "HOLA")):
                    frames = []
                    for _ in range(12):
                        hands = [0.0] * 126
                        hands[0] = float(label_index)
                        frames.append({
                            "hands": hands,
                            "pose": [0.0] * 99,
                            "face_blendshapes": [0.0] * 52,
                            "hand_count": 1,
                            "pose_visible": True,
                            "face_visible": True,
                            "blendshapes_visible": True,
                        })
                    for sample_index in range(3):
                        sequence_id = f"{split}-{participant_index}-{label_index}-{sample_index}"
                        sequence_ids.append(sequence_id)
                        with patch.dict(os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}):
                            encrypted = encrypt_sequence_payload({
                                "feature_version": FEATURE_VERSION,
                                "dataset_split": split,
                                "frames": frames,
                            })
                        records.append({
                            "id": sequence_id,
                            "label": label,
                            "participant_hash": participant_hash,
                            "feature_version": FEATURE_VERSION,
                            "encrypted_payload": encrypted,
                        })

        store = FakeSequenceStore(sequence_ids, records=records)
        with tempfile.TemporaryDirectory() as directory, patch.dict(
            os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}
        ):
            model_path = Path(directory) / "dynamic.keras"
            model = SignSequenceModel(store, model_path, model_key)
            fit_sizes = []

            def create_model(_keras, _class_count):
                fake = FakeModel()
                fit_sizes.append(fake.fit_sizes)
                return fake

            fake_keras = SimpleNamespace(
                callbacks=FakeCallbacks,
                backend=FakeBackend,
            )
            fake_tf = SimpleNamespace(keras=SimpleNamespace(utils=FakeUtils))
            with patch.object(SignSequenceModel, "_keras", return_value=(fake_tf, fake_keras)):
                with patch.object(SignSequenceModel, "_create_model", side_effect=create_model):
                    result = model.train()

            self.assertTrue(model_path.is_file())
            self.assertEqual(fit_sizes[-1], [18])
            self.assertTrue(result["metrics"]["independent_test"]["not_used_for_fit"])
            self.assertEqual(result["metrics"]["independent_test"]["samples"], 18)
            self.assertEqual(result["metrics"]["macro_f1"], 1.0)


if __name__ == "__main__":
    unittest.main()
