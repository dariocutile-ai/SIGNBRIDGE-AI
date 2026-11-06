import unittest
import os
from unittest.mock import patch

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

import api_server
from backend.security.sequence_crypto import decrypt_sequence_payload, participant_digest


class FastAPIEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        cls.token = api_server.create_access_token({"sub": "test-operator"})
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

    def test_login_uses_configured_operator_and_signed_jwt(self):
        response = self.client.post(
            "/api/auth/token",
            data={"username": "test-operator", "password": "test-only-password-123"},
        )
        self.assertEqual(response.status_code, 200)
        token = response.json()["access_token"]
        self.assertEqual(api_server.decode_operator_token(token), "test-operator")

    def test_privileged_routes_reject_missing_tokens(self):
        cases = (
            ("post", "/api/train"),
            ("post", "/api/v2/train"),
            ("delete", "/api/reset"),
            ("get", "/api/model/status"),
            ("get", "/api/v2/model/status"),
            ("post", "/api/sign-sequences/model/rollback"),
            ("post", "/api/v2/predict"),
            ("post", "/api/nlp/correct"),
            ("delete", "/api/ai/history"),
        )
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path)
                self.assertEqual(response.status_code, 401)

    def test_expired_and_wrong_audience_tokens_are_rejected(self):
        from datetime import timedelta

        expired = api_server.create_access_token(
            {"sub": "test-operator"},
            expires_delta=timedelta(seconds=-1),
        )
        self.assertIsNone(api_server.decode_operator_token(expired))

        wrong_audience = api_server.jwt.encode(
            {
                "sub": "test-operator",
                "iat": 2000000000,
                "exp": 2000000300,
                "iss": api_server.JWT_ISSUER,
                "aud": "wrong-audience",
            },
            api_server.SECRET_KEY,
            algorithm="HS256",
        )
        self.assertIsNone(api_server.decode_operator_token(wrong_audience))

    def test_landmarks_reject_non_finite_values(self):
        response = self.client.post(
            "/api/predict",
            content='{"landmarks": [' + ",".join(["NaN"] * 63) + "]}",
            headers={**self.headers, "Content-Type": "application/json"},
        )
        self.assertEqual(response.status_code, 422)

    def test_dynamic_capture_requires_explicit_consent_before_storage(self):
        frames = [
            {
                "timestamp_ms": index * 100,
                "hands": [0.0] * 126,
                "pose": [0.0] * 99,
                "face": [0.0] * 1434,
                "face_blendshapes": [0.0] * 52,
                "hand_count": 1,
                "face_visible": True,
                "pose_visible": True,
                "blendshapes_visible": True,
            }
            for index in range(12)
        ]
        before = api_server.sqlite_store.get_sign_sequence_summary()["sequences"]
        response = self.client.post(
            "/api/sign-sequences",
            headers=self.headers,
            json={
                "label": "HOLA",
                "participant_code": "test-participant-01",
                "consent_to_store": False,
                "frames": frames,
            },
        )
        after = api_server.sqlite_store.get_sign_sequence_summary()["sequences"]

        self.assertEqual(response.status_code, 400)
        self.assertEqual(before, after)

    def test_dynamic_capture_keeps_a_signer_out_of_both_evaluation_groups(self):
        encryption_key = Fernet.generate_key().decode("ascii")
        frames = [
            {
                "timestamp_ms": index * 100,
                "hands": [0.0] * 126,
                "pose": [0.0] * 99,
                "face": [0.0] * 1434,
                "face_blendshapes": [0.0] * 52,
                "hand_count": 1,
                "face_visible": True,
                "pose_visible": True,
                "blendshapes_visible": True,
            }
            for index in range(12)
        ]
        payload = {
            "label": "HOLA",
            "participant_code": "partition-test-signer",
            "consent_to_store": True,
            "dataset_split": "development",
            "frames": frames,
        }

        with patch.dict(os.environ, {"SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY": encryption_key}):
            before = api_server.sqlite_store.get_sign_sequence_summary()["sequences"]
            first = self.client.post("/api/sign-sequences", headers=self.headers, json=payload)
            second = self.client.post(
                "/api/sign-sequences",
                headers=self.headers,
                json={**payload, "dataset_split": "independent_test"},
            )
            after = api_server.sqlite_store.get_sign_sequence_summary()["sequences"]
            participant_hash = participant_digest(payload["participant_code"])
            stored_payloads = api_server.sqlite_store.get_sign_sequence_payloads_for_participant(participant_hash)
            stored = decrypt_sequence_payload(stored_payloads[0])

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 409)
        self.assertEqual(after, before + 1)
        self.assertEqual(stored["dataset_split"], "development")

    def test_validation_errors_do_not_echo_submitted_values(self):
        marker = "private-input-marker-for-validation-test"
        response = self.client.post(
            "/api/v2/predict",
            headers=self.headers,
            json={"landmarks": [marker]},
        )
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(marker, response.text)

    def test_prediction_websocket_requires_authenticated_subprotocol(self):
        from starlette.websockets import WebSocketDisconnect

        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect("/api/ws/predict") as socket:
                socket.receive_json()

        with self.client.websocket_connect(
            "/api/ws/predict",
            subprotocols=["signbridge.jwt", self.token],
        ) as socket:
            socket.send_json({"landmarks": [0.0] * 63})
            self.assertEqual(socket.receive_json()["prediction"], "Sin modelo")

    def test_settings_endpoint_roundtrip(self):
        response = self.client.get("/api/settings", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        original_settings = response.json()
        self.assertIn("ai_provider", original_settings)

        try:
            update = self.client.put("/api/settings", headers=self.headers, json={"offline_mode": True})
            self.assertEqual(update.status_code, 200)
            self.assertTrue(update.json()["offline_mode"])
        finally:
            self.client.put(
                "/api/settings",
                headers=self.headers,
                json={"offline_mode": original_settings.get("offline_mode", False)},
            )

    def test_ai_chat_endpoint_offline(self):
        response = self.client.post(
            "/api/ai/chat",
            headers=self.headers,
            json={"message": "hola ayuda", "provider": "offline", "session_id": "api-test"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["provider"], "offline")

    def test_ai_history_clear_removes_persisted_conversation_memory(self):
        api_server.memory_manager.add_message("history-clear-test", "user", "local-only-test-message")
        response = self.client.delete("/api/ai/history", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "success")
        self.assertEqual(api_server.memory_manager.recent_messages("history-clear-test"), [])

    def test_system_metrics_endpoint(self):
        response = self.client.get("/api/system/metrics", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn("system", payload)
        self.assertIn("model", payload)
        self.assertIn("ai", payload)

    def test_empty_session_reports_confidence_as_unavailable(self):
        response = self.client.get("/api/stats/session", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        if response.json().get("total_predictions") == 0:
            self.assertIsNone(response.json().get("confidence_avg"))

    def test_predict_endpoint_contract(self):
        feature_count = api_server.predictor.expected_features or 126
        if feature_count not in api_server.ALLOWED_LANDMARK_LENGTHS:
            feature_count = 126
        response = self.client.post(
            "/api/predict",
            headers=self.headers,
            json={"landmarks": [0.0] * feature_count},
        )
        self.assertIn(response.status_code, (200, 422, 500))
        if response.status_code == 200:
            self.assertIn("prediction", response.json())


if __name__ == "__main__":
    unittest.main()
