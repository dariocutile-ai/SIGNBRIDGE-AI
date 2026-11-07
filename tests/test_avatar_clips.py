import unittest
import uuid

from fastapi.testclient import TestClient
from passlib.context import CryptContext

import api_server
from backend.core import runtime


def make_clip(**overrides):
    keys = [
        {"t": 0.0, "bones": {"rightUpperArm": [0.0, 0.5, 0.2]}, "expr": {}},
        {"t": 0.5, "bones": {"rightUpperArm": [0.1, 0.9, 0.0], "rightHand": [0.0, 0.0, 0.3]}, "expr": {"blink": 0.2}},
        {"t": 1.0, "bones": {"rightUpperArm": [0.0, 0.5, 0.2]}, "expr": {}},
    ]
    clip = {
        "gloss": "PRUEBA_HOLA",
        "label": "Prueba",
        "duration": 1.0,
        "fps": 12,
        "signer_code": "FIRM-001",
        "consent_to_store": True,
        "keys": keys,
    }
    clip.update(overrides)
    return clip


class AvatarClipTests(unittest.TestCase):
    operator_user = "clip-operator"
    viewer_user = "clip-viewer"

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        password_hash = CryptContext(schemes=["bcrypt"]).hash("clip-password-123")
        for name, role in ((cls.operator_user, "operator"), (cls.viewer_user, "viewer")):
            runtime.OPERATOR_HASHES[name] = password_hash
            runtime.OPERATOR_ROLES[name] = role

        def headers(user):
            return {"Authorization": f"Bearer {runtime.create_access_token({'sub': user})}"}

        cls.admin = headers("test-operator")
        cls.operator = headers(cls.operator_user)
        cls.viewer = headers(cls.viewer_user)

    @classmethod
    def tearDownClass(cls):
        for name in (cls.operator_user, cls.viewer_user):
            runtime.OPERATOR_HASHES.pop(name, None)
            runtime.OPERATOR_ROLES.pop(name, None)

    def test_clip_lifecycle_draft_validate_delete(self):
        created = self.client.post("/api/avatar/clips", json=make_clip(), headers=self.operator)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["status"], "draft")
        clip_id = created.json()["id"]

        listed = self.client.get("/api/avatar/clips", headers=self.viewer).json()["clips"]
        mine = next(item for item in listed if item["id"] == clip_id)
        self.assertEqual(mine["status"], "draft")
        self.assertEqual(mine["gloss"], "PRUEBA_HOLA")
        self.assertEqual(len(mine["keys"]), 3)
        self.assertIsNone(mine["validated_by"])

        # Un operador no puede validar ni borrar.
        self.assertEqual(self.client.post(f"/api/avatar/clips/{clip_id}/validate", json={"validated_by": "Persona Sorda"}, headers=self.operator).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/avatar/clips/{clip_id}", headers=self.operator).status_code, 403)

        validated = self.client.post(
            f"/api/avatar/clips/{clip_id}/validate",
            json={"validated_by": "Ana Intérprete LSBO", "note": "Revisada en sesión"},
            headers=self.admin,
        )
        self.assertEqual(validated.status_code, 200)
        listed = self.client.get("/api/avatar/clips", headers=self.viewer).json()["clips"]
        mine = next(item for item in listed if item["id"] == clip_id)
        self.assertEqual(mine["status"], "validated")
        self.assertEqual(mine["validated_by"], "Ana Intérprete LSBO")

        self.assertEqual(self.client.delete(f"/api/avatar/clips/{clip_id}", headers=self.admin).status_code, 200)
        self.assertEqual(self.client.delete(f"/api/avatar/clips/{clip_id}", headers=self.admin).status_code, 404)

    def test_requires_consent_and_operator_role(self):
        self.assertEqual(self.client.post("/api/avatar/clips", json=make_clip(consent_to_store=False), headers=self.operator).status_code, 422)
        self.assertEqual(self.client.post("/api/avatar/clips", json=make_clip(), headers=self.viewer).status_code, 403)
        self.assertEqual(self.client.post("/api/avatar/clips", json=make_clip()).status_code, 401)

    def test_rejects_invalid_payloads(self):
        bad_bone = make_clip()
        bad_bone["keys"][1]["bones"] = {"../etc": [0, 0, 0]}
        self.assertEqual(self.client.post("/api/avatar/clips", json=bad_bone, headers=self.operator).status_code, 422)

        out_of_range = make_clip()
        out_of_range["keys"][1]["bones"] = {"rightHand": [0, 0, 9.0]}
        self.assertEqual(self.client.post("/api/avatar/clips", json=out_of_range, headers=self.operator).status_code, 422)

        bad_expr = make_clip()
        bad_expr["keys"][1]["expr"] = {"blink": 5}
        self.assertEqual(self.client.post("/api/avatar/clips", json=bad_expr, headers=self.operator).status_code, 422)

        for override in ({"gloss": "con espacios"}, {"duration": 99}, {"keys": make_clip()["keys"][:2]}, {"unknown": True}):
            self.assertEqual(self.client.post("/api/avatar/clips", json=make_clip(**override), headers=self.operator).status_code, 422, override)

    def test_unknown_clip_id_is_404_and_malformed_is_422(self):
        self.assertEqual(self.client.delete(f"/api/avatar/clips/{uuid.uuid4()}", headers=self.admin).status_code, 404)
        self.assertEqual(self.client.delete("/api/avatar/clips/no-es-uuid", headers=self.admin).status_code, 422)

    def test_actions_are_audited(self):
        created = self.client.post("/api/avatar/clips", json=make_clip(gloss="AUDITADA"), headers=self.operator).json()
        self.client.delete(f"/api/avatar/clips/{created['id']}", headers=self.admin)
        actions = {entry["action"] for entry in runtime.sqlite_store.get_audit_log(100)}
        self.assertIn("avatar_clip_create", actions)
        self.assertIn("avatar_clip_delete", actions)


if __name__ == "__main__":
    unittest.main()
