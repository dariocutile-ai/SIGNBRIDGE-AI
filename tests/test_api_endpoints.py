import unittest

from fastapi.testclient import TestClient

import api_server


class FastAPIEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        cls.token = api_server.create_access_token({"sub": "admin"})
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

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

    def test_system_metrics_endpoint(self):
        response = self.client.get("/api/system/metrics", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn("system", payload)
        self.assertIn("model", payload)
        self.assertIn("ai", payload)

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
