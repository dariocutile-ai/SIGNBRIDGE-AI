import json
import logging
import os
import pickle
from pathlib import Path

import numpy as np
from backend.security.model_integrity import verify_artifact_integrity


class SignPredictor:
    """Carga el modelo una sola vez y ejecuta inferencia en tiempo real."""

    def __init__(
        self,
        model_file="modelo.pkl",
        scaler_file="scaler.pkl",
        metadata_file="model_info.json",
        tensorflow_model_file=None,
        integrity_key=None,
    ):
        self.model_file = Path(model_file)
        self.scaler_file = Path(scaler_file) if scaler_file else None
        self.metadata_file = Path(metadata_file) if metadata_file else None
        self.tensorflow_model_file = Path(tensorflow_model_file) if tensorflow_model_file else self.model_file.with_suffix(".keras")
        self.integrity_key = integrity_key if integrity_key is not None else os.getenv("SIGNBRIDGE_MODEL_INTEGRITY_KEY", "")
        self.logger = logging.getLogger("signbridge.predictor")
        self.model = None
        self.scaler = None
        self.expected_features = None
        self.classes_ = None
        self.model_backend = None
        self.active_model_file = None
        self.load_model()

    def _load_metadata(self):
        if not self.metadata_file or not self.metadata_file.is_file():
            return {}

        try:
            with open(self.metadata_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}

    def _load_scaler(self):
        if self.scaler_file and self.scaler_file.is_file():
            with open(self.scaler_file, "rb") as f:
                self.scaler = pickle.load(f)

    def _verified_artifacts(self, metadata, model_path):
        paths = {"model": model_path}
        if self.scaler_file and self.scaler_file.is_file():
            paths["scaler"] = self.scaler_file
        if "scaler" not in paths:
            self.logger.warning("Model loading refused because the matching scaler is missing.")
            return False
        if not verify_artifact_integrity(metadata, paths, self.integrity_key):
            self.logger.error("Model loading refused: artifact signature is missing, invalid, or mismatched.")
            return False
        return True

    def _load_tensorflow_model(self, metadata):
        if not self.tensorflow_model_file.is_file():
            return False

        try:
            os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
            import tensorflow as tf

            if not self._verified_artifacts(metadata, self.tensorflow_model_file):
                return False

            self.model = tf.keras.models.load_model(self.tensorflow_model_file, safe_mode=True)
            self._load_scaler()
            self.classes_ = np.array(metadata.get("classes") or [], dtype=object)
            self.expected_features = metadata.get("features")

            if not self.expected_features and getattr(self.model, "input_shape", None):
                self.expected_features = int(self.model.input_shape[-1])

            if self.classes_.size == 0:
                raise ValueError("El modelo TensorFlow no tiene clases guardadas en model_info.json.")

            self.model_backend = "tensorflow"
            self.active_model_file = self.tensorflow_model_file
            return True
        except Exception:
            self.logger.exception("TensorFlow model could not be loaded.")
            self.model = None
            self.scaler = None
            self.expected_features = None
            self.classes_ = None
            self.model_backend = None
            self.active_model_file = None
            return False

    def load_model(self):
        """Carga el modelo y, si existe, el scaler asociado."""
        self.model = None
        self.scaler = None
        self.expected_features = None
        self.classes_ = None
        self.model_backend = None
        self.active_model_file = None

        metadata = self._load_metadata()
        prefers_tensorflow = (
            metadata.get("algorithm") == "tensorflow"
            or metadata.get("model_backend") == "tensorflow"
            or metadata.get("model_type") == "TensorFlowKeras"
        )

        if prefers_tensorflow and self._load_tensorflow_model(metadata):
            return True

        try:
            if not self.model_file.is_file():
                return False
            if not self._verified_artifacts(metadata, self.model_file):
                return False

            with open(self.model_file, "rb") as f:
                self.model = pickle.load(f)

            self._load_scaler()

            self.expected_features = getattr(self.model, "n_features_in_", None)
            if not self.expected_features and self.scaler is not None:
                self.expected_features = getattr(self.scaler, "n_features_in_", None)
            self.classes_ = np.array(getattr(self.model, "classes_", []), dtype=object)
            self.model_backend = "sklearn"
            self.active_model_file = self.model_file
            return True
        except Exception:
            self.logger.exception("Sklearn model could not be loaded.")
            self.model = None
            self.scaler = None
            self.expected_features = None
            self.classes_ = None
            self.model_backend = None
            self.active_model_file = None
            return False

    def is_ready(self):
        """Indica si el modelo esta cargado y listo para predecir."""
        return self.model is not None

    def reload(self):
        """Recarga el modelo despues de entrenar, resetear o reemplazar archivos."""
        return self.load_model()

    def predict(self, landmarks):
        """
        Recibe landmarks planos y devuelve la seña predicha junto con su confianza.

        Soporta modelos entrenados con scaler y modelos simples sin scaler.
        """
        if not self.is_ready():
            return None, 0.0

        if self.expected_features and len(landmarks) != self.expected_features:
            raise ValueError(
                f"El modelo espera {self.expected_features} valores, pero recibio {len(landmarks)}."
            )

        features = np.array(landmarks, dtype=np.float32).reshape(1, -1)
        if np.count_nonzero(np.abs(features) > 1e-6) < 10:
            return None, 0.0

        if self.scaler is not None:
            features = self.scaler.transform(features)

        probabilities = self._predict_probabilities(features)[0]
        best_index = int(np.argmax(probabilities))
        prediction = self.classes_[best_index]
        probability = float(probabilities[best_index])

        if probability > 0.4:
            return prediction, probability

        return None, 0.0

    def _predict_probabilities(self, features):
        if self.model_backend == "tensorflow":
            probabilities = self.model(features, training=False)
            if hasattr(probabilities, "numpy"):
                probabilities = probabilities.numpy()
            return np.asarray(probabilities, dtype=np.float32)

        return np.asarray(self.model.predict_proba(features), dtype=np.float32)

    def predict_labels(self, features):
        """Devuelve etiquetas para un lote de landmarks ya validado."""
        if not self.is_ready():
            return np.array([])

        features = np.asarray(features, dtype=np.float32)
        if features.ndim == 1:
            features = features.reshape(1, -1)

        if self.expected_features and features.shape[1] != self.expected_features:
            raise ValueError(
                f"El modelo espera {self.expected_features} valores, pero recibio {features.shape[1]}."
            )

        if self.scaler is not None:
            features = self.scaler.transform(features)

        if self.model_backend == "tensorflow":
            probabilities = self._predict_probabilities(features)
            return self.classes_[np.argmax(probabilities, axis=1)]

        return self.model.predict(features)
