import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from passlib.context import CryptContext

import api_server
from backend.core import runtime
from backend.database.migrations import MIGRATIONS, apply_migrations, current_version
from backend.security.roles import load_operator_roles, role_allows


class RoleLoadingTests(unittest.TestCase):
    def test_without_configuration_everyone_is_admin(self):
        self.assertEqual(load_operator_roles(None, ["a", "b"]), {"a": "admin", "b": "admin"})
        self.assertEqual(load_operator_roles("  ", ["a"]), {"a": "admin"})

    def test_unlisted_operators_default_to_operator(self):
        roles = load_operator_roles(json.dumps({"a": "viewer"}), ["a", "b"])
        self.assertEqual(roles, {"a": "viewer", "b": "operator"})

    def test_invalid_configuration_is_rejected(self):
        with self.assertRaises(RuntimeError):
            load_operator_roles(json.dumps({"a": "root"}), ["a"])
        with self.assertRaises(RuntimeError):
            load_operator_roles(json.dumps({"ghost": "admin"}), ["a"])
        with self.assertRaises(RuntimeError):
            load_operator_roles("[1]", ["a"])
        with self.assertRaises(RuntimeError):
            load_operator_roles("no-json", ["a"])

    def test_role_hierarchy(self):
        self.assertTrue(role_allows("admin", "operator"))
        self.assertTrue(role_allows("operator", "viewer"))
        self.assertFalse(role_allows("viewer", "admin"))
        self.assertFalse(role_allows(None, "viewer"))


class MigrationTests(unittest.TestCase):
    def test_migrations_are_applied_once_and_in_order(self):
        with tempfile.TemporaryDirectory() as directory:
            conn = sqlite3.connect(Path(directory) / "m.db")
            first = apply_migrations(conn)
            second = apply_migrations(conn)
            self.assertEqual(first, [version for version, _, _ in MIGRATIONS])
            self.assertEqual(second, [])
            self.assertEqual(current_version(conn), MIGRATIONS[-1][0])
            tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertIn("audit_log", tables)
            conn.close()

    def test_runtime_database_is_on_latest_schema(self):
        self.assertEqual(runtime.sqlite_store.schema_version(), MIGRATIONS[-1][0])


class RoleEnforcementTests(unittest.TestCase):
    viewer = "viewer-user"

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        runtime.OPERATOR_HASHES[cls.viewer] = CryptContext(schemes=["bcrypt"]).hash("viewer-password-123")
        runtime.OPERATOR_ROLES[cls.viewer] = "viewer"
        cls.admin_headers = {"Authorization": f"Bearer {runtime.create_access_token({'sub': 'test-operator'})}"}
        cls.viewer_headers = {"Authorization": f"Bearer {runtime.create_access_token({'sub': cls.viewer})}"}

    @classmethod
    def tearDownClass(cls):
        runtime.OPERATOR_HASHES.pop(cls.viewer, None)
        runtime.OPERATOR_ROLES.pop(cls.viewer, None)

    def test_auth_me_reports_the_effective_role(self):
        self.assertEqual(self.client.get("/api/auth/me", headers=self.admin_headers).json()["role"], "admin")
        self.assertEqual(self.client.get("/api/auth/me", headers=self.viewer_headers).json()["role"], "viewer")

    def test_viewer_can_read_but_not_run_destructive_actions(self):
        self.assertEqual(self.client.get("/api/model/status", headers=self.viewer_headers).status_code, 200)
        for method, path in (("delete", "/api/reset"), ("post", "/api/train"), ("post", "/api/sign-sequences/train"), ("delete", "/api/ai/history")):
            response = getattr(self.client, method)(path, headers=self.viewer_headers)
            self.assertEqual(response.status_code, 403, f"{method.upper()} {path}")

    def test_denied_attempt_is_recorded_in_the_audit_log(self):
        self.client.delete("/api/reset", headers=self.viewer_headers)
        entries = runtime.sqlite_store.get_audit_log(50, "access_denied")
        self.assertTrue(any(entry["actor"] == self.viewer and entry["outcome"] == "denied" for entry in entries))

    def test_audit_endpoint_is_admin_only(self):
        self.assertEqual(self.client.get("/api/audit", headers=self.viewer_headers).status_code, 403)
        response = self.client.get("/api/audit?limit=5", headers=self.admin_headers)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["schema_version"], MIGRATIONS[-1][0])
        self.assertLessEqual(len(body["entries"]), 5)
        self.assertEqual(self.client.get("/api/audit").status_code, 401)

    def test_failed_login_is_audited_without_credentials(self):
        secret_attempt = "intento-incorrecto-98765"
        response = self.client.post("/api/auth/token", data={"username": "test-operator", "password": secret_attempt})
        self.assertEqual(response.status_code, 401)
        entries = runtime.sqlite_store.get_audit_log(20, "login")
        self.assertTrue(any(entry["outcome"] == "failed" for entry in entries))
        self.assertNotIn(secret_attempt, json.dumps(entries))

    def test_audit_limit_is_validated(self):
        self.assertEqual(self.client.get("/api/audit?limit=100000", headers=self.admin_headers).status_code, 422)


class RouteContractTests(unittest.TestCase):
    PUBLIC = {"/", "/health", "/api/health", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}

    def test_every_protected_get_route_requires_a_token(self):
        client = TestClient(api_server.app)
        checked = 0
        for route in api_server.app.routes:
            methods = getattr(route, "methods", None) or set()
            path = getattr(route, "path", "")
            if "GET" not in methods or path in self.PUBLIC or "{" in path:
                continue
            checked += 1
            self.assertEqual(client.get(path).status_code, 401, f"GET {path} debería exigir autenticación")
        self.assertGreater(checked, 10)

    def test_public_routes_are_limited_to_the_health_check(self):
        client = TestClient(api_server.app)
        for path in ("/", "/health", "/api/health"):
            self.assertEqual(client.get(path).status_code, 200)


if __name__ == "__main__":
    unittest.main()
