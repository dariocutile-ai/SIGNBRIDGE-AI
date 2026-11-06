import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from backend.security.model_integrity import verify_artifact_integrity
from model_manager import ModelManager
from predictor import SignPredictor


class ModelTrainingIntegrationTests(unittest.TestCase):
    def test_training_persists_holdout_metadata_and_signed_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = root / "samples.csv"
            model_file = root / "modelo.pkl"
            scaler_file = root / "scaler.pkl"
            tensorflow_file = root / "modelo.keras"
            metadata_file = root / "model_info.json"
            history = root / "models_history"
            key = "independent-random-model-integrity-key-0123456789"

            rng = np.random.default_rng(4)
            class_a = rng.normal(0.0, 0.03, size=(20, 63))
            class_b = rng.normal(0.8, 0.03, size=(20, 63))
            with dataset.open("w", encoding="utf-8") as stream:
                stream.write("clase," + ",".join(f"p{i}" for i in range(63)) + "\n")
                for label, samples in (("A", class_a), ("B", class_b)):
                    for row in samples:
                        stream.write(label + "," + ",".join(map(str, row)) + "\n")

            manager = ModelManager(
                str(dataset),
                str(model_file),
                str(scaler_file),
                str(tensorflow_file),
                integrity_key=key,
            )
            manager.metadata_file = str(metadata_file)
            manager.history_dir = str(history)

            try:
                trained, message = manager.train_model("random_forest")

                self.assertTrue(trained, message)
                metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
                self.assertEqual(metadata["evaluation_status"], "holdout_provisional_single_signer_metadata_unavailable")
                self.assertFalse(metadata["test_is_external"])
                self.assertEqual(metadata["train_augmented_samples"], metadata["train_samples"] * 4)
                self.assertEqual(metadata["test_samples"], 8)
                self.assertEqual(metadata["validation_samples"], 0)
                self.assertEqual(len(metadata["dataset_sha256"]), 64)
                self.assertTrue(verify_artifact_integrity(metadata, {"model": model_file, "scaler": scaler_file}, key))

                predictor = SignPredictor(model_file, scaler_file, metadata_file, tensorflow_file, integrity_key=key)
                self.assertTrue(predictor.is_ready())
                self.assertIsNotNone(predictor.predict(class_a[0])[0])
            finally:
                manager.close()


if __name__ == "__main__":
    unittest.main()
