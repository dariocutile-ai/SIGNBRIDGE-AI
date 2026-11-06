import json
import hashlib
import logging
import os
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from time import perf_counter
from typing import Any

import numpy as np

from backend.security.model_integrity import create_artifact_integrity, verify_artifact_integrity
from backend.security.sequence_crypto import SequenceEncryptionError, decrypt_sequence_payload

FEATURE_VERSION = "mediapipe-holistic-v1"
SEQUENCE_LENGTH = 64
MODEL_FEATURE_COUNT = 280
MODEL_FEATURE_VERSION = "hands-pose-expression-body-normalized-v2"
MIN_SAMPLES_PER_CLASS = 9
MIN_PARTICIPANTS_PER_CLASS = 3
MAX_EPOCHS = 24
DATASET_SPLITS = {"development", "independent_test"}


class SequenceModelError(RuntimeError):
    """Raised when dynamic-sign training or inference cannot be completed safely."""


def _positive_threshold(name: str, default: float, lower: float, upper: float) -> float:
    try:
        value = float(os.getenv(name, str(default)))
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a number.") from exc
    if not lower <= value <= upper:
        raise RuntimeError(f"{name} must be between {lower} and {upper}.")
    return value


def _feature_row(frame: dict[str, Any]) -> np.ndarray:
    hands = np.asarray(frame.get("hands", []), dtype=np.float32)
    pose = np.asarray(frame.get("pose", []), dtype=np.float32)
    expressions = np.asarray(frame.get("face_blendshapes", []), dtype=np.float32)
    if hands.shape != (126,) or pose.shape != (99,) or expressions.shape != (52,):
        raise SequenceModelError("Una grabación usa un esquema de landmarks no compatible.")
    masks = np.asarray(
        [
            min(max(int(frame.get("hand_count", 0)), 0), 2) / 2,
            float(bool(frame.get("pose_visible"))),
            float(bool(frame.get("face_visible")) and bool(frame.get("blendshapes_visible"))),
        ],
        dtype=np.float32,
    )
    hands = hands.reshape(2, 21, 3).copy()
    pose = pose.reshape(33, 3).copy()
    if masks[1] > 0:
        shoulders = pose[[11, 12]]
        shoulder_width = float(np.linalg.norm(shoulders[0, :2] - shoulders[1, :2]))
        if np.isfinite(shoulder_width) and shoulder_width >= 0.04:
            origin = shoulders[:, :2].mean(axis=0)
            pose[:, :2] = (pose[:, :2] - origin) / shoulder_width
            pose[:, 2] /= shoulder_width
            for hand in hands:
                if np.any(np.abs(hand) > 1e-8):
                    hand[:, :2] = (hand[:, :2] - origin) / shoulder_width
                    hand[:, 2] /= shoulder_width

    row = np.concatenate((hands.reshape(-1), pose.reshape(-1), expressions, masks))
    if row.shape != (MODEL_FEATURE_COUNT,) or not np.isfinite(row).all():
        raise SequenceModelError("Una grabación contiene valores de landmarks no válidos.")
    return row


def _resample_sequence(frames: list[dict[str, Any]]) -> np.ndarray:
    if len(frames) < 12:
        raise SequenceModelError("Cada seña debe contener al menos 12 fotogramas.")
    values = np.stack([_feature_row(frame) for frame in frames]).astype(np.float32, copy=False)
    if len(values) == SEQUENCE_LENGTH:
        return values
    positions = np.linspace(0, len(values) - 1, SEQUENCE_LENGTH, dtype=np.float32)
    lower = np.floor(positions).astype(np.int32)
    upper = np.minimum(lower + 1, len(values) - 1)
    weights = (positions - lower)[:, None]
    return values[lower] * (1.0 - weights) + values[upper] * weights


class SignSequenceModel:
    """Encrypted-sequence training, signer-held-out evaluation and inference."""

    def __init__(self, store, model_path: str | Path, integrity_key: str, logger=None):
        self.store = store
        self.model_path = Path(model_path)
        self.info_path = self.model_path.with_suffix(".info.json")
        self.history_dir = self.model_path.parent / "models_history" / "sign_sequences"
        self.integrity_key = integrity_key
        self.logger = logger or logging.getLogger("signbridge.sequence_model")
        self._operation_lock = RLock()
        self.model = None
        self.metadata = None
        self.minimum_macro_f1 = _positive_threshold("SIGNBRIDGE_SEQUENCE_MIN_MACRO_F1", 0.85, 0.5, 0.99)
        self.confidence_threshold = _positive_threshold("SIGNBRIDGE_SEQUENCE_CONFIDENCE_THRESHOLD", 0.75, 0.5, 0.99)

    @staticmethod
    def _dataset_fingerprint(sequence_ids: list[str]) -> str:
        digest = hashlib.sha256()
        for sequence_id in sorted(sequence_ids):
            digest.update(sequence_id.encode("utf-8"))
            digest.update(b"\0")
        return digest.hexdigest()

    def _current_dataset_fingerprint(self) -> str:
        return self._dataset_fingerprint(self.store.get_sign_sequence_ids(FEATURE_VERSION))

    @staticmethod
    def _payload_split(payload: dict[str, Any]) -> str:
        split = payload.get("dataset_split", "development")
        if not isinstance(split, str) or split not in DATASET_SPLITS:
            raise SequenceModelError("Una grabaci\u00f3n tiene un grupo de evaluaci\u00f3n no v\u00e1lido.")
        return split

    def assert_participant_split(self, participant_hash: str, requested_split: str) -> None:
        if requested_split not in DATASET_SPLITS:
            raise SequenceModelError("El grupo de evaluaci\u00f3n seleccionado no es v\u00e1lido.")

        existing_splits = set()
        for encrypted_payload in self.store.get_sign_sequence_payloads_for_participant(participant_hash):
            payload = decrypt_sequence_payload(encrypted_payload)
            existing_splits.add(self._payload_split(payload))

        if len(existing_splits) > 1:
            raise SequenceModelError("Este participante ya tiene grabaciones asignadas a m\u00e1s de un grupo.")
        if existing_splits and requested_split not in existing_splits:
            raise SequenceModelError(
                "Todas las grabaciones de un participante deben permanecer en el mismo grupo de evaluaci\u00f3n."
            )

    def dataset_summary(self) -> dict[str, Any]:
        summary = self.store.get_sign_sequence_summary()
        grouped: dict[str, dict[str, dict[str, Any]]] = {
            split: {} for split in sorted(DATASET_SPLITS)
        }
        participants_by_split: dict[str, set[str]] = {split: set() for split in DATASET_SPLITS}
        counts_by_split = {split: 0 for split in DATASET_SPLITS}
        participant_splits: dict[str, str] = {}

        try:
            for record in self.store.get_sign_sequences_for_training():
                if record["feature_version"] != FEATURE_VERSION:
                    continue
                payload = decrypt_sequence_payload(record["encrypted_payload"])
                split = self._payload_split(payload)
                participant = record["participant_hash"]
                previous_split = participant_splits.setdefault(participant, split)
                if previous_split != split:
                    raise SequenceModelError("Hay participantes repartidos entre grupos de evaluaci\u00f3n.")
                label = record["label"]
                counts_by_split[split] += 1
                participants_by_split[split].add(participant)
                item = grouped[split].setdefault(label, {"sequences": 0, "participants": set()})
                item["sequences"] += 1
                item["participants"].add(participant)
        except (SequenceEncryptionError, SequenceModelError):
            summary["partition_status"] = "unavailable"
            summary["partitions"] = {
                split: {"sequences": 0, "participants": 0, "classes": []}
                for split in sorted(DATASET_SPLITS)
            }
            return summary

        summary["partition_status"] = "available"
        summary["partitions"] = {
            split: {
                "sequences": counts_by_split[split],
                "participants": len(participants_by_split[split]),
                "classes": [
                    {
                        "label": label,
                        "sequences": values["sequences"],
                        "participants": len(values["participants"]),
                    }
                    for label, values in sorted(grouped[split].items())
                ],
            }
            for split in sorted(DATASET_SPLITS)
        }
        return summary

    @staticmethod
    def _keras():
        try:
            import tensorflow as tf
        except Exception as exc:
            raise SequenceModelError("TensorFlow no está disponible para entrenar señas dinámicas.") from exc
        return tf, tf.keras

    @staticmethod
    def _create_model(keras, class_count: int):
        inputs = keras.Input(shape=(SEQUENCE_LENGTH, MODEL_FEATURE_COUNT), name="holistic_sequence")
        values = keras.layers.Conv1D(64, kernel_size=5, padding="same", activation="relu")(inputs)
        values = keras.layers.LayerNormalization()(values)
        values = keras.layers.Dropout(0.25)(values)
        values = keras.layers.Bidirectional(keras.layers.GRU(48, dropout=0.15))(values)
        values = keras.layers.Dense(64, activation="relu")(values)
        values = keras.layers.Dropout(0.3)(values)
        outputs = keras.layers.Dense(class_count, activation="softmax", name="sign_class")(values)
        model = keras.Model(inputs=inputs, outputs=outputs, name="signbridge_holistic_sequence")
        model.compile(
            optimizer=keras.optimizers.Adam(learning_rate=0.001),
            loss="sparse_categorical_crossentropy",
            metrics=["sparse_categorical_accuracy"],
        )
        return model

    def _load_if_valid(self) -> bool:
        if self.model is not None and self.metadata:
            return True
        self.model = None
        self.metadata = None
        if not self.model_path.is_file() or not self.info_path.is_file():
            return False
        try:
            with self.info_path.open("r", encoding="utf-8") as stream:
                metadata = json.load(stream)
            if metadata.get("feature_version") != FEATURE_VERSION:
                return False
            if metadata.get("model_feature_version") != MODEL_FEATURE_VERSION:
                return False
            if not verify_artifact_integrity(metadata, {"model": self.model_path}, self.integrity_key):
                self.logger.error("Dynamic-sign model integrity verification failed; model remains unavailable.")
                return False
            _, keras = self._keras()
            self.model = keras.models.load_model(self.model_path, safe_mode=True)
            self.metadata = metadata
            return True
        except Exception:
            self.logger.exception("Could not load a verified dynamic-sign model.")
            self.model = None
            self.metadata = None
            return False

    def status(self) -> dict[str, Any]:
        with self._operation_lock:
            ready = self._load_if_valid()
            current_fingerprint = self._current_dataset_fingerprint()
            metadata = self.metadata or {}
            return {
                "model_ready": ready,
                "dataset_outdated": bool(ready and metadata.get("dataset_fingerprint") != current_fingerprint),
                "sequence_count": self.store.get_sign_sequence_summary()["sequences"],
                "feature_version": FEATURE_VERSION,
                "sequence_length": SEQUENCE_LENGTH,
                "minimum_macro_f1": self.minimum_macro_f1,
                "confidence_threshold": self.confidence_threshold,
                "evaluation": metadata.get("evaluation") if ready else None,
                "class_counts": metadata.get("class_counts") if ready else None,
                "samples": metadata.get("samples") if ready else None,
                "participants": metadata.get("participants") if ready else None,
                "rollback_versions": self._rollback_versions_locked(),
            }

    def _rollback_versions_locked(self) -> list[dict[str, Any]]:
        if self.history_dir.is_symlink() or not self.history_dir.is_dir():
            return []

        versions = []
        for version_directory in sorted(self.history_dir.iterdir(), reverse=True):
            if version_directory.is_symlink() or not version_directory.is_dir():
                continue
            archived_model = version_directory / self.model_path.name
            archived_info = version_directory / self.info_path.name
            if archived_model.is_symlink() or archived_info.is_symlink():
                continue
            if not archived_model.is_file() or not archived_info.is_file():
                continue
            try:
                with archived_info.open("r", encoding="utf-8") as stream:
                    metadata = json.load(stream)
                if metadata.get("feature_version") != FEATURE_VERSION:
                    continue
                if metadata.get("model_feature_version") != MODEL_FEATURE_VERSION:
                    continue
                if not verify_artifact_integrity(metadata, {"model": archived_model}, self.integrity_key):
                    continue
            except (OSError, json.JSONDecodeError):
                continue

            evaluation = metadata.get("evaluation") or {}
            versions.append({
                "version_id": version_directory.name,
                "trained_at": metadata.get("trained_at"),
                "macro_f1": evaluation.get("macro_f1"),
            })
        return versions

    def rollback(self, version_id: str | None = None) -> dict[str, Any]:
        with self._operation_lock:
            return self._rollback_locked(version_id)

    def _rollback_locked(self, version_id: str | None = None) -> dict[str, Any]:
        versions = self._rollback_versions_locked()
        if not versions:
            raise SequenceModelError("No hay una versi\u00f3n din\u00e1mica anterior verificada para restaurar.")
        selected = next(
            (version for version in versions if version["version_id"] == version_id),
            None,
        ) if version_id is not None else versions[0]
        if selected is None:
            raise SequenceModelError("La versi\u00f3n din\u00e1mica solicitada no est\u00e1 disponible.")

        version_directory = self.history_dir / selected["version_id"]
        archived_model = version_directory / self.model_path.name
        archived_info = version_directory / self.info_path.name
        with archived_info.open("r", encoding="utf-8") as stream:
            metadata = json.load(stream)
        if not verify_artifact_integrity(metadata, {"model": archived_model}, self.integrity_key):
            raise SequenceModelError("La integridad de la versi\u00f3n din\u00e1mica anterior no es v\u00e1lida.")

        _, keras = self._keras()
        try:
            restored_model = keras.models.load_model(archived_model, safe_mode=True)
        except Exception as exc:
            raise SequenceModelError("No se pudo cargar de forma segura la versi\u00f3n din\u00e1mica anterior.") from exc

        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="signbridge-rollback-", dir=self.model_path.parent) as temporary_directory:
            temporary_root = Path(temporary_directory)
            staged_model = temporary_root / self.model_path.name
            staged_info = temporary_root / self.info_path.name
            shutil.copy2(archived_model, staged_model)
            shutil.copy2(archived_info, staged_info)
            if not verify_artifact_integrity(metadata, {"model": staged_model}, self.integrity_key):
                raise SequenceModelError("La copia de la versi\u00f3n din\u00e1mica anterior no super\u00f3 la verificaci\u00f3n.")

            backup_directory = None
            if self.model_path.is_file() and self.info_path.is_file():
                backup_directory = self.history_dir / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
                backup_directory.mkdir(parents=True, exist_ok=False)
                shutil.copy2(self.model_path, backup_directory / self.model_path.name)
                shutil.copy2(self.info_path, backup_directory / self.info_path.name)

            os.replace(staged_model, self.model_path)
            try:
                os.replace(staged_info, self.info_path)
            except Exception:
                if backup_directory:
                    shutil.copy2(backup_directory / self.model_path.name, self.model_path)
                    shutil.copy2(backup_directory / self.info_path.name, self.info_path)
                else:
                    self.model_path.unlink(missing_ok=True)
                    self.info_path.unlink(missing_ok=True)
                raise

        self.model = restored_model
        self.metadata = metadata
        return {
            "status": "success",
            "message": "Se restaur\u00f3 la versi\u00f3n din\u00e1mica anterior verificada.",
            "version_id": selected["version_id"],
        }

    def invalidate(self) -> None:
        """Remove approved artifacts after a training sequence is deleted."""
        with self._operation_lock:
            self._invalidate_locked()

    def delete_sequence(self, sequence_id: str) -> bool:
        """Delete a sample and its trained derivatives as one model operation."""
        with self._operation_lock:
            if not self.store.delete_sign_sequence(sequence_id):
                return False
            self._invalidate_locked()
            return True

    def _invalidate_locked(self) -> None:
        self.model = None
        self.metadata = None
        for artifact in (self.model_path, self.info_path):
            if artifact.is_symlink() or artifact.is_file():
                artifact.unlink(missing_ok=True)
            elif artifact.exists():
                raise SequenceModelError("El artefacto del modelo dinámico tiene un tipo de archivo inesperado.")
        if self.history_dir.is_symlink():
            self.history_dir.unlink(missing_ok=True)
        elif self.history_dir.exists():
            shutil.rmtree(self.history_dir)

    def train(self) -> dict[str, Any]:
        with self._operation_lock:
            return self._train_locked()

    def _train_locked(self) -> dict[str, Any]:
        if not self.integrity_key or len(self.integrity_key.encode("utf-8")) < 32:
            raise SequenceModelError("Configure SIGNBRIDGE_MODEL_INTEGRITY_KEY antes de entrenar el modelo dinámico.")

        records = self.store.get_sign_sequences_for_training()
        if not records:
            raise SequenceModelError("Todavía no hay grabaciones de señas dinámicas.")

        samples_by_split: dict[str, list[tuple[str, str, np.ndarray]]] = {
            split: [] for split in DATASET_SPLITS
        }
        participant_splits: dict[str, str] = {}
        for record in records:
            if record["feature_version"] != FEATURE_VERSION:
                continue
            payload = decrypt_sequence_payload(record["encrypted_payload"])
            if payload.get("feature_version") != FEATURE_VERSION:
                continue
            split = self._payload_split(payload)
            participant = record["participant_hash"]
            previous_split = participant_splits.setdefault(participant, split)
            if previous_split != split:
                raise SequenceModelError("Hay participantes repartidos entre desarrollo y prueba independiente.")
            frames = payload.get("frames")
            if not isinstance(frames, list):
                continue
            try:
                sequence = _resample_sequence(frames)
            except SequenceModelError:
                continue
            samples_by_split[split].append((record["label"], participant, sequence))

        development_samples = samples_by_split["development"]
        independent_test_samples = samples_by_split["independent_test"]
        if not development_samples:
            raise SequenceModelError("No hay grabaciones válidas para desarrollo del modelo holístico actual.")
        if not independent_test_samples:
            raise SequenceModelError(
                "No se activo ningun candidato: captura una cohorte de prueba independiente con firmantes reservados."
            )

        labels = sorted({sample[0] for sample in development_samples})
        test_labels = {sample[0] for sample in independent_test_samples}
        if len(labels) < 2:
            raise SequenceModelError("Se necesitan al menos dos señas distintas para entrenar.")
        if test_labels != set(labels):
            raise SequenceModelError(
                "La cohorte de prueba independiente debe contener cada seña de desarrollo y ninguna seña nueva."
            )

        development_counts_by_label = {}
        independent_test_counts_by_label = {}
        for label in labels:
            label_samples = [sample for sample in development_samples if sample[0] == label]
            label_participants = {sample[1] for sample in label_samples}
            development_counts_by_label[label] = {
                "sequences": len(label_samples),
                "participants": len(label_participants),
            }
            if len(label_samples) < MIN_SAMPLES_PER_CLASS:
                raise SequenceModelError(f"La seña {label} necesita al menos {MIN_SAMPLES_PER_CLASS} grabaciones.")
            if len(label_participants) < MIN_PARTICIPANTS_PER_CLASS:
                raise SequenceModelError(f"La seña {label} necesita grabaciones de al menos {MIN_PARTICIPANTS_PER_CLASS} participantes distintos.")

            test_label_samples = [sample for sample in independent_test_samples if sample[0] == label]
            test_label_participants = {sample[1] for sample in test_label_samples}
            independent_test_counts_by_label[label] = {
                "sequences": len(test_label_samples),
                "participants": len(test_label_participants),
            }
            if len(test_label_samples) < MIN_SAMPLES_PER_CLASS:
                raise SequenceModelError(
                    f"La prueba independiente de {label} necesita al menos {MIN_SAMPLES_PER_CLASS} grabaciones; esto solo es un umbral operativo."
                )
            if len(test_label_participants) < MIN_PARTICIPANTS_PER_CLASS:
                raise SequenceModelError(
                    f"La prueba independiente de {label} necesita al menos {MIN_PARTICIPANTS_PER_CLASS} firmantes reservados."
                )

        X = np.stack([sample[2] for sample in development_samples]).astype(np.float32)
        y_labels = np.asarray([sample[0] for sample in development_samples])
        groups = np.asarray([sample[1] for sample in development_samples])
        X_test = np.stack([sample[2] for sample in independent_test_samples]).astype(np.float32)
        y_test_labels = np.asarray([sample[0] for sample in independent_test_samples])
        label_to_index = {label: index for index, label in enumerate(labels)}
        y = np.asarray([label_to_index[label] for label in y_labels], dtype=np.int32)
        y_test = np.asarray([label_to_index[label] for label in y_test_labels], dtype=np.int32)
        participants = sorted({sample[1] for sample in development_samples})
        independent_test_participants = sorted({sample[1] for sample in independent_test_samples})

        tf, keras = self._keras()
        from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score

        tf.keras.utils.set_random_seed(42)
        predictions = np.full(len(y), -1, dtype=np.int32)
        fold_accuracies = []
        fold_f1 = []
        for participant in participants:
            train_indices = np.flatnonzero(groups != participant)
            test_indices = np.flatnonzero(groups == participant)
            if not len(test_indices) or set(y[train_indices]) != set(range(len(labels))):
                continue

            keras.backend.clear_session()
            model = self._create_model(keras, len(labels))
            class_counts = np.bincount(y[train_indices], minlength=len(labels))
            class_weights = {
                index: float(len(train_indices) / (len(labels) * max(class_counts[index], 1)))
                for index in range(len(labels))
            }
            callbacks = [
                keras.callbacks.EarlyStopping(
                    monitor="loss",
                    min_delta=0.001,
                    patience=4,
                    restore_best_weights=True,
                )
            ]
            model.fit(
                X[train_indices],
                y[train_indices],
                epochs=MAX_EPOCHS,
                batch_size=min(16, len(train_indices)),
                class_weight=class_weights,
                callbacks=callbacks,
                verbose=0,
            )
            fold_predictions = np.argmax(model.predict(X[test_indices], verbose=0), axis=1)
            predictions[test_indices] = fold_predictions
            fold_accuracies.append(float(accuracy_score(y[test_indices], fold_predictions)))
            fold_f1.append(float(f1_score(y[test_indices], fold_predictions, average="macro", zero_division=0)))
            del model
            keras.backend.clear_session()

        evaluated = predictions >= 0
        if not evaluated.any():
            raise SequenceModelError("No se pudo crear una evaluación que mantenga participantes separados entre entrenamiento y prueba.")

        validation_macro_f1 = float(f1_score(y[evaluated], predictions[evaluated], average="macro", labels=np.arange(len(labels)), zero_division=0))
        validation_accuracy = float(accuracy_score(y[evaluated], predictions[evaluated]))
        if validation_macro_f1 < self.minimum_macro_f1:
            raise SequenceModelError(
                f"El candidato no supero la validacion por participante: F1 macro {validation_macro_f1:.3f}, por debajo del umbral configurable {self.minimum_macro_f1:.3f}."
            )

        validation_report = classification_report(
            y[evaluated],
            predictions[evaluated],
            labels=np.arange(len(labels)),
            target_names=labels,
            output_dict=True,
            zero_division=0,
        )
        validation_confusion = confusion_matrix(
            y[evaluated],
            predictions[evaluated],
            labels=np.arange(len(labels)),
        ).tolist()

        keras.backend.clear_session()
        final_model = self._create_model(keras, len(labels))
        all_class_counts = np.bincount(y, minlength=len(labels))
        class_weights = {
            index: float(len(y) / (len(labels) * max(all_class_counts[index], 1)))
            for index in range(len(labels))
        }
        final_model.fit(
            X,
            y,
            epochs=MAX_EPOCHS,
            batch_size=min(16, len(y)),
            class_weight=class_weights,
            callbacks=[
                keras.callbacks.EarlyStopping(
                    monitor="loss",
                    min_delta=0.001,
                    patience=4,
                    restore_best_weights=True,
                )
            ],
            verbose=0,
        )

        inference_started = perf_counter()
        test_probabilities = final_model.predict(X_test, verbose=0)
        inference_ms = (perf_counter() - inference_started) * 1000
        test_predictions = np.argmax(test_probabilities, axis=1)
        test_confidences = np.max(test_probabilities, axis=1)
        accepted = test_confidences >= self.confidence_threshold
        macro_f1 = float(
            f1_score(y_test, test_predictions, average="macro", labels=np.arange(len(labels)), zero_division=0)
        )
        accuracy = float(accuracy_score(y_test, test_predictions))
        if macro_f1 < self.minimum_macro_f1:
            raise SequenceModelError(
                f"El candidato no se activo: F1 macro de la prueba independiente {macro_f1:.3f}, por debajo del umbral configurable {self.minimum_macro_f1:.3f}."
            )

        report = classification_report(
            y_test,
            test_predictions,
            labels=np.arange(len(labels)),
            target_names=labels,
            output_dict=True,
            zero_division=0,
        )
        confusion_labels = np.append(np.arange(len(labels)), len(labels))
        confusion_with_abstention = confusion_matrix(
            y_test,
            np.where(accepted, test_predictions, len(labels)),
            labels=confusion_labels,
        ).tolist()
        accepted_macro_f1 = (
            float(f1_score(y_test[accepted], test_predictions[accepted], average="macro", labels=np.arange(len(labels)), zero_division=0))
            if accepted.any()
            else None
        )
        metadata = {
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "feature_version": FEATURE_VERSION,
            "model_feature_version": MODEL_FEATURE_VERSION,
            "sequence_length": SEQUENCE_LENGTH,
            "features_per_frame": MODEL_FEATURE_COUNT,
            "classes": labels,
            "dataset_fingerprint": self._dataset_fingerprint(
                [record["id"] for record in records if record["feature_version"] == FEATURE_VERSION]
            ),
            "samples": len(development_samples),
            "participants": len(participants),
            "independent_test_samples": len(independent_test_samples),
            "independent_test_participants": len(independent_test_participants),
            "class_counts": development_counts_by_label,
            "independent_test_class_counts": independent_test_counts_by_label,
            "evaluation": {
                "method": "leave-one-participant-out-development-plus-independent-test",
                "accuracy": round(accuracy, 4),
                "macro_f1": round(macro_f1, 4),
                "validation_accuracy": round(validation_accuracy, 4),
                "validation_macro_f1": round(validation_macro_f1, 4),
                "participant_fold_accuracy_mean": round(float(np.mean(fold_accuracies)), 4),
                "participant_fold_macro_f1_mean": round(float(np.mean(fold_f1)), 4),
                "validation_sequences": int(evaluated.sum()),
                "validation_classification_report": validation_report,
                "validation_confusion_matrix": {"labels": labels, "counts": validation_confusion},
                "classification_report": report,
                "confusion_matrix": {
                    "labels": [*labels, "NO_ESTOY_SEGURO"],
                    "counts": confusion_with_abstention,
                },
                "confidence_threshold": self.confidence_threshold,
                "test_coverage": round(float(accepted.mean()), 4),
                "test_abstention_rate": round(float((~accepted).mean()), 4),
                "accepted_test_macro_f1": round(accepted_macro_f1, 4) if accepted_macro_f1 is not None else None,
                "test_inference_latency_ms_per_sequence": round(inference_ms / max(len(X_test), 1), 3),
                "independent_test": {
                    "participant_disjoint": True,
                    "not_used_for_fit": True,
                    "samples": len(independent_test_samples),
                    "participants": len(independent_test_participants),
                    "class_counts": independent_test_counts_by_label,
                    "status": "independent_test_gate_passed",
                },
                "status": "participant_disjoint_validation_and_independent_test_passed",
            },
            "confidence_threshold": self.confidence_threshold,
            "model_state": "active_after_participant-disjoint-validation-and-independent-test",
        }
        self._save_candidate(final_model, metadata)
        self.model = final_model
        self.metadata = metadata
        return {
            "status": "success",
            "message": "Modelo dinámico entrenado y activado después de superar la validación por participante.",
            "metrics": metadata["evaluation"],
            "classes": labels,
            "samples": len(development_samples),
            "participants": len(participants),
            "independent_test_samples": len(independent_test_samples),
            "independent_test_participants": len(independent_test_participants),
        }

    def _save_candidate(self, model, metadata: dict[str, Any]) -> None:
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="signbridge-sequence-", dir=self.model_path.parent) as temporary_directory:
            temporary_root = Path(temporary_directory)
            candidate_model = temporary_root / "candidate.keras"
            candidate_info = temporary_root / "candidate.info.json"
            model.save(candidate_model)
            signed_metadata = {
                **metadata,
                "artifact_integrity": create_artifact_integrity({"model": candidate_model}, self.integrity_key),
            }
            candidate_info.write_text(json.dumps(signed_metadata, ensure_ascii=False, indent=2), encoding="utf-8")

            backup_directory = None
            if self.model_path.exists() or self.info_path.exists():
                backup_directory = self.history_dir / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
                backup_directory.mkdir(parents=True, exist_ok=False)
                if self.model_path.exists():
                    shutil.copy2(self.model_path, backup_directory / self.model_path.name)
                if self.info_path.exists():
                    shutil.copy2(self.info_path, backup_directory / self.info_path.name)

            os.replace(candidate_model, self.model_path)
            try:
                os.replace(candidate_info, self.info_path)
            except Exception:
                if backup_directory and (backup_directory / self.model_path.name).exists():
                    shutil.copy2(backup_directory / self.model_path.name, self.model_path)
                elif self.model_path.exists():
                    self.model_path.unlink()
                if backup_directory and (backup_directory / self.info_path.name).exists():
                    shutil.copy2(backup_directory / self.info_path.name, self.info_path)
                elif self.info_path.exists():
                    self.info_path.unlink()
                raise

    def predict(self, frames: list[dict[str, Any]]) -> dict[str, Any]:
        with self._operation_lock:
            return self._predict_locked(frames)

    def _predict_locked(self, frames: list[dict[str, Any]]) -> dict[str, Any]:
        if not self._load_if_valid():
            raise SequenceModelError("Todavía no hay un modelo dinámico aprobado. Reúne ejemplos de varios participantes y entrénalo primero.")
        sequence = _resample_sequence(frames)
        probabilities = self.model.predict(sequence[None, ...], verbose=0)[0]
        best_index = int(np.argmax(probabilities))
        confidence = float(probabilities[best_index])
        accepted = confidence >= self.confidence_threshold
        labels = self.metadata["classes"]
        return {
            "prediction": labels[best_index] if accepted else "No estoy seguro",
            "candidate": labels[best_index],
            "probability": round(confidence, 4),
            "accepted": accepted,
            "confidence_threshold": self.confidence_threshold,
        }
