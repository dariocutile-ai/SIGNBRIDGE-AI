import json
import unittest

from fastapi import HTTPException
from passlib.context import CryptContext

from backend.security.auth import LoginAttemptGuard, load_jwt_secret, load_operator_hashes, verify_password


class AuthenticationSecurityTests(unittest.TestCase):
    def test_jwt_configuration_requires_a_non_placeholder_secret(self):
        with self.assertRaises(RuntimeError):
            load_jwt_secret(None)
        with self.assertRaises(RuntimeError):
            load_jwt_secret("REPLACE_WITH_A_RANDOM_SECRET_LONG_ENOUGH")

    def test_operator_configuration_accepts_hashes_but_never_plaintext(self):
        password_hash = CryptContext(schemes=["bcrypt"], deprecated="auto").hash("local-test-password-123")
        operators = load_operator_hashes(json.dumps({"operator-test": password_hash}))
        self.assertEqual(set(operators), {"operator-test"})
        self.assertTrue(verify_password("local-test-password-123", operators["operator-test"]))
        self.assertFalse(verify_password("wrong-password", operators["operator-test"]))
        with self.assertRaises(RuntimeError):
            load_operator_hashes(json.dumps({"operator-test": "plaintext-is-not-a-password-hash"}))

    def test_login_attempt_guard_limits_repeated_failures(self):
        guard = LoginAttemptGuard(max_attempts=3, window_seconds=60)
        key = "local-test-address"
        for _ in range(3):
            guard.check([key])
            guard.failed([key])
        with self.assertRaises(HTTPException) as error:
            guard.check([key])
        self.assertEqual(error.exception.status_code, 429)

        guard.succeeded([key])
        guard.check([key])


if __name__ == "__main__":
    unittest.main()
