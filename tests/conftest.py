import json
import os
import secrets
import tempfile

from passlib.context import CryptContext


_test_data_dir = tempfile.mkdtemp(prefix="signbridge-pytest-")
os.environ["SIGNBRIDGE_DATA_DIR"] = _test_data_dir
os.environ["SIGNBRIDGE_LOG_DIR"] = os.path.join(_test_data_dir, "logs")
os.environ["SIGNBRIDGE_SKIP_RUNTIME_SEED"] = "true"
os.environ["JWT_SECRET_KEY"] = secrets.token_hex(32)
os.environ["SIGNBRIDGE_MODEL_INTEGRITY_KEY"] = secrets.token_hex(32)
os.environ["SIGNBRIDGE_OPERATOR_HASHES"] = json.dumps({
    "test-operator": CryptContext(schemes=["bcrypt"], deprecated="auto").hash("test-only-password-123")
})
os.environ["SIGNBRIDGE_ALLOW_EXTERNAL_AI"] = "false"
