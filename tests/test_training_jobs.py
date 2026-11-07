import threading
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from passlib.context import CryptContext

import api_server
from backend.core import runtime
from backend.services.training_jobs import TrainingBusyError, TrainingJobManager


def wait_for(manager, job_id, timeout=5.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = manager.get(job_id)
        if job and job["status"] not in ("queued", "running"):
            return job
        time.sleep(0.02)
    raise AssertionError("El trabajo no terminó a tiempo.")


class JobManagerTests(unittest.TestCase):
    def make(self, train, after=lambda: {"accuracy_percent": 91.2, "processed_samples": 100, "classes": ["A", "B"]}):
        self.recorded = []
        return TrainingJobManager(train, after, self.recorded.append)

    def test_successful_job_records_metrics_and_history(self):
        manager = self.make(lambda algorithm: (True, f"Entrenado con {algorithm}"))
        job = manager.submit("random_forest", "admin")
        self.assertEqual(job["status"], "queued")
        done = wait_for(manager, job["id"])
        self.assertEqual(done["status"], "succeeded")
        self.assertEqual(done["metrics"]["accuracy_percent"], 91.2)
        self.assertIsNotNone(done["duration_s"])
        self.assertEqual(len(self.recorded), 1)
        self.assertEqual(self.recorded[0]["id"], job["id"])

    def test_rejected_training_is_a_failed_job_with_the_reason(self):
        manager = self.make(lambda algorithm: (False, "No hay datos en la base de datos."))
        done = wait_for(manager, manager.submit("svm", "admin")["id"])
        self.assertEqual(done["status"], "failed")
        self.assertIn("No hay datos", done["message"])
        self.assertIsNone(done["metrics"])
        self.assertEqual(self.recorded[0]["status"], "failed")

    def test_unexpected_error_hides_internal_details(self):
        def boom(_algorithm):
            raise ValueError("ruta secreta C:/interno/datos.csv")

        manager = self.make(boom)
        done = wait_for(manager, manager.submit("svm", "admin")["id"])
        self.assertEqual(done["status"], "failed")
        self.assertNotIn("secreta", done["message"])

    def test_only_one_job_at_a_time(self):
        gate = threading.Event()

        def slow(_algorithm):
            gate.wait(5)
            return True, "ok"

        manager = self.make(slow)
        first = manager.submit("random_forest", "admin")
        with self.assertRaises(TrainingBusyError) as caught:
            manager.submit("svm", "admin")
        self.assertEqual(caught.exception.job["id"], first["id"])
        self.assertEqual(manager.active()["id"], first["id"])
        gate.set()
        wait_for(manager, first["id"])
        self.assertIsNone(manager.active())
        second = manager.submit("svm", "admin")  # ya se puede encolar otro
        wait_for(manager, second["id"])
        self.assertEqual([job["id"] for job in manager.list()], [second["id"], first["id"]])


class TrainingEndpointTests(unittest.TestCase):
    viewer = "train-viewer"

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(api_server.app)
        runtime.OPERATOR_HASHES[cls.viewer] = CryptContext(schemes=["bcrypt"]).hash("train-password-123")
        runtime.OPERATOR_ROLES[cls.viewer] = "viewer"
        cls.admin = {"Authorization": f"Bearer {runtime.create_access_token({'sub': 'test-operator'})}"}
        cls.viewer_headers = {"Authorization": f"Bearer {runtime.create_access_token({'sub': cls.viewer})}"}

    @classmethod
    def tearDownClass(cls):
        runtime.OPERATOR_HASHES.pop(cls.viewer, None)
        runtime.OPERATOR_ROLES.pop(cls.viewer, None)

    def test_job_endpoints_require_admin_to_start_and_any_operator_to_read(self):
        self.assertEqual(self.client.post("/api/train/jobs", headers=self.viewer_headers).status_code, 403)
        self.assertEqual(self.client.post("/api/train/jobs").status_code, 401)
        self.assertEqual(self.client.get("/api/train/jobs", headers=self.viewer_headers).status_code, 200)
        self.assertEqual(self.client.get("/api/train/runs", headers=self.viewer_headers).status_code, 200)
        self.assertEqual(self.client.get("/api/train/jobs").status_code, 401)

    def test_invalid_algorithm_and_unknown_job(self):
        self.assertEqual(self.client.post("/api/train/jobs?algorithm=magia", headers=self.admin).status_code, 422)
        self.assertEqual(self.client.get("/api/train/jobs/00000000-0000-4000-8000-000000000000", headers=self.admin).status_code, 404)
        self.assertEqual(self.client.get("/api/train/jobs/no-es-uuid", headers=self.admin).status_code, 422)

    def test_full_flow_is_asynchronous_and_leaves_a_history_entry(self):
        fake_info = {"processed_samples": 321, "classes": ["A", "B", "C"], "accuracy_percent": 88.5, "evaluation_status": "ok", "evaluation_method": "holdout"}
        with patch.object(runtime.model_manager, "train_model", return_value=(True, "Modelo entrenado.")), \
             patch.object(runtime.predictor, "reload"), \
             patch.object(runtime, "read_model_info", return_value=fake_info):
            started = self.client.post("/api/train/jobs?algorithm=random_forest", headers=self.admin)
            self.assertEqual(started.status_code, 202)
            job_id = started.json()["id"]
            for _ in range(100):
                job = self.client.get(f"/api/train/jobs/{job_id}", headers=self.admin).json()
                if job["status"] not in ("queued", "running"):
                    break
                time.sleep(0.05)
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(job["metrics"]["accuracy_percent"], 88.5)

        runs = self.client.get("/api/train/runs", headers=self.admin).json()["runs"]
        mine = next(run for run in runs if run["id"] == job_id)
        self.assertEqual((mine["status"], mine["samples"], mine["classes"], mine["accuracy"]), ("succeeded", 321, 3, 88.5))
        self.assertEqual(mine["requested_by"], "test-operator")

        actions = {entry["action"] for entry in runtime.sqlite_store.get_audit_log(100)}
        self.assertIn("train_model_job", actions)

    def test_failed_training_is_reported_not_raised(self):
        with patch.object(runtime.model_manager, "train_model", return_value=(False, "No hay datos en la base de datos.")):
            job_id = self.client.post("/api/train/jobs", headers=self.admin).json()["id"]
            for _ in range(100):
                job = self.client.get(f"/api/train/jobs/{job_id}", headers=self.admin).json()
                if job["status"] not in ("queued", "running"):
                    break
                time.sleep(0.05)
        self.assertEqual(job["status"], "failed")
        self.assertIn("No hay datos", job["message"])


if __name__ == "__main__":
    unittest.main()
