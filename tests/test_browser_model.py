import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import StandardScaler

import api_server
from backend.core import runtime
from backend.services.onnx_export import (
    OnnxExportError,
    export_model_to_onnx,
    read_browser_model_info,
    verify_equivalence,
)


def make_model(features=126):
    rng = np.random.default_rng(7)
    X = np.vstack([rng.normal(loc=c, scale=0.3, size=(50, features)) for c in (0, 1, 2)]).astype(np.float32)
    y = np.repeat(["A", "HOLA", "Ñ"], 50)
    scaler = StandardScaler().fit(X)
    model = RandomForestClassifier(n_estimators=15, random_state=0).fit(scaler.transform(X), y)
    return model, scaler, X


class ExportTests(unittest.TestCase):
    def test_onnx_matches_scikit_learn(self):
        model, scaler, X = make_model()
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            info = export_model_to_onnx(model, scaler, 126, out, source_sha256="abc", algorithm="random_forest")
            self.assertEqual(info.classes, ["A", "HOLA", "Ñ"])
            self.assertEqual(info.features, 126)
            self.assertEqual(info.sha256, hashlib.sha256((out / "sign_model.onnx").read_bytes()).hexdigest())
            self.assertEqual(read_browser_model_info(out).sha256, info.sha256)
            report = verify_equivalence(model, scaler, out / "sign_model.onnx", X[::2])
            self.assertTrue(report["ok"], report)
            self.assertEqual(report["label_agreement"], 1.0)

    def test_export_without_scaler_also_works(self):
        model, scaler, X = make_model()
        plain = RandomForestClassifier(n_estimators=5, random_state=0).fit(X, np.repeat(["A", "B", "C"], 50))
        with tempfile.TemporaryDirectory() as directory:
            export_model_to_onnx(plain, None, 126, Path(directory), source_sha256="x", algorithm="random_forest")
            self.assertTrue(verify_equivalence(plain, None, Path(directory) / "sign_model.onnx", X[::5])["ok"])

    def test_models_without_probabilities_are_rejected(self):
        with self.assertRaises(OnnxExportError):
            export_model_to_onnx(object(), None, 126, Path(tempfile.gettempdir()), source_sha256="x", algorithm="tensorflow")


class BrowserModelEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        cls.headers = {"Authorization": f"Bearer {runtime.create_access_token({'sub': 'test-operator'})}"}

    def test_requires_authentication(self):
        self.assertEqual(self.client.get("/api/model/browser").status_code, 401)
        self.assertEqual(self.client.get("/api/model/browser/file").status_code, 401)
        self.assertEqual(self.client.post("/api/predictions/record", json={"prediction": "A", "probability": 0.9, "inference_ms": 3}).status_code, 401)

    def test_unavailable_without_a_trained_model(self):
        with patch.object(runtime.predictor, "is_ready", return_value=False):
            body = self.client.get("/api/model/browser", headers=self.headers).json()
        self.assertFalse(body["available"])
        self.assertTrue(body["reason"])

    def test_tensorflow_models_are_reported_as_not_available(self):
        with patch.object(runtime.predictor, "is_ready", return_value=True), \
             patch.object(runtime.predictor, "model_backend", "tensorflow"):
            self.assertFalse(self.client.get("/api/model/browser", headers=self.headers).json()["available"])

    def test_serves_the_exported_model_with_an_etag(self):
        model, scaler, _ = make_model()
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            with patch.object(runtime, "BROWSER_MODEL_DIR", target), \
                 patch("backend.api.endpoints.browser_model.BROWSER_MODEL_DIR", target), \
                 patch.object(runtime.predictor, "is_ready", return_value=True), \
                 patch.object(runtime.predictor, "model", model), \
                 patch.object(runtime.predictor, "scaler", scaler), \
                 patch.object(runtime.predictor, "model_backend", "sklearn"), \
                 patch.object(runtime.predictor, "expected_features", 126):
                status = self.client.get("/api/model/browser", headers=self.headers).json()
                self.assertTrue(status["available"], status)
                info = status["info"]
                self.assertEqual(info["features"], 126)
                self.assertEqual(info["classes"], ["A", "HOLA", "Ñ"])
                self.assertAlmostEqual(info["confidence_threshold"], 0.4)

                file_response = self.client.get("/api/model/browser/file", headers=self.headers)
                self.assertEqual(file_response.status_code, 200)
                self.assertEqual(file_response.headers["etag"], f'"{info["sha256"]}"')
                self.assertEqual(hashlib.sha256(file_response.content).hexdigest(), info["sha256"])
                self.assertIn("no-cache", file_response.headers["cache-control"])

                # Una segunda consulta reutiliza la exportación (mismo sha256).
                again = self.client.get("/api/model/browser", headers=self.headers).json()["info"]
                self.assertEqual(again["sha256"], info["sha256"])

    def test_record_endpoint_accepts_only_label_confidence_and_time(self):
        ok = self.client.post("/api/predictions/record", json={"prediction": "HOLA", "probability": 0.93, "inference_ms": 4.2}, headers=self.headers)
        self.assertEqual(ok.status_code, 204)
        # Sin etiqueta (por debajo del umbral) también es válido.
        self.assertEqual(self.client.post("/api/predictions/record", json={"prediction": None, "probability": 0.0, "inference_ms": 1}, headers=self.headers).status_code, 204)
        # Nunca se aceptan landmarks ni campos extra: la privacidad es parte del contrato.
        self.assertEqual(self.client.post("/api/predictions/record", json={"prediction": "A", "probability": 0.9, "inference_ms": 1, "landmarks": [0.1] * 126}, headers=self.headers).status_code, 422)
        self.assertEqual(self.client.post("/api/predictions/record", json={"prediction": "A", "probability": 1.5, "inference_ms": 1}, headers=self.headers).status_code, 422)
        self.assertEqual(self.client.post("/api/predictions/record", json={"prediction": "A", "probability": 0.5, "inference_ms": -1}, headers=self.headers).status_code, 422)


if __name__ == "__main__":
    unittest.main()
