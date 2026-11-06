import csv
import gc
import hashlib
import json
import logging
import os
import pickle
import shutil
import tempfile
import threading
import time
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import List, Tuple

import numpy as np
from backend.ai.training_pipeline import prepare_training_data
from backend.security.model_integrity import create_artifact_integrity


ALLOWED_LANDMARK_LENGTHS = {63, 126}
MODEL_REGISTRY = {"random_forest", "svm", "mlp", "tensorflow"}


class ModelManager:
    """Entrena y versiona modelos LSBO con controles de calidad de datos."""

    def __init__(
        self,
        csv_file: str = "datos_senas.csv",
        model_file: str = "modelo.pkl",
        scaler_file: str = "scaler.pkl",
        tensorflow_model_file: str | None = None,
        integrity_key: str | None = None,
    ) -> None:
        self.csv_file = csv_file
        self.model_file = model_file
        self.scaler_file = scaler_file
        self.tensorflow_model_file = tensorflow_model_file or str(Path(model_file).with_suffix(".keras"))
        self.metadata_file = "model_info.json"
        self.log_file = str(Path(model_file).parent / "logs" / "model_training.log")
        self.history_dir = "models_history"
        self.integrity_key = integrity_key if integrity_key is not None else os.getenv("SIGNBRIDGE_MODEL_INTEGRITY_KEY", "")
        self.file_lock = threading.Lock()
        self._setup_logging()

    def _setup_logging(self) -> None:
        logger_id = hashlib.sha256(str(Path(self.log_file).resolve()).encode("utf-8")).hexdigest()[:12]
        self.logger = logging.getLogger(f"SignBridge_AI.{logger_id}")
        self.logger.setLevel(logging.INFO)
        self.logger.propagate = False

        if not self.logger.handlers:
            Path(self.log_file).parent.mkdir(parents=True, exist_ok=True)
            handler = RotatingFileHandler(self.log_file, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8")
            handler.setFormatter(logging.Formatter("%(asctime)s - %(levelname)s - %(message)s"))
            self.logger.addHandler(handler)

    def close(self) -> None:
        for handler in list(self.logger.handlers):
            self.logger.removeHandler(handler)
            handler.close()

    def _generate_file_hash(self, filepath: str) -> str:
        hasher = hashlib.sha256()
        try:
            path = Path(filepath)
            if path.is_dir():
                for child in sorted(p for p in path.rglob("*") if p.is_file()):
                    hasher.update(str(child.relative_to(path)).encode("utf-8"))
                    with open(child, "rb") as f:
                        for chunk in iter(lambda: f.read(1024 * 1024), b""):
                            hasher.update(chunk)
            else:
                with open(path, "rb") as f:
                    for chunk in iter(lambda: f.read(1024 * 1024), b""):
                        hasher.update(chunk)
            return hasher.hexdigest()
        except Exception as exc:
            self.logger.error(f"Error al generar SHA-256 para {filepath}: {exc}")
            return "HASH_ERROR"

    def _managed_artifacts(self) -> tuple[str, ...]:
        return (self.model_file, self.tensorflow_model_file, self.scaler_file, self.metadata_file)

    def _copy_artifact(self, source: str, destination: str) -> None:
        source_path = Path(source)
        destination_path = Path(destination)
        if source_path.is_dir():
            if destination_path.exists():
                shutil.rmtree(destination_path)
            shutil.copytree(source_path, destination_path)
        else:
            destination_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source_path, destination_path)

    def _remove_artifact(self, filepath: str) -> None:
        path = Path(filepath)
        if path.is_dir():
            shutil.rmtree(path)
        elif path.exists():
            path.unlink()

    def save_data(self, landmarks: List[float], label: str) -> None:
        if not landmarks or len(landmarks) not in ALLOWED_LANDMARK_LENGTHS:
            self.logger.warning(f"Frame incompleto ignorado: {len(landmarks) if landmarks else 0} valores.")
            return

        with self.file_lock:
            file_exists = os.path.isfile(self.csv_file)
            try:
                with open(self.csv_file, mode="a", newline="", encoding="utf-8") as f:
                    writer = csv.writer(f)
                    if not file_exists:
                        writer.writerow(["clase"] + [f"p{i}" for i in range(len(landmarks))])
                    writer.writerow([label.strip().upper()] + landmarks)
            except Exception as exc:
                self.logger.error(f"Error al guardar datos en CSV: {exc}")

    def _create_backups(self) -> bool:
        try:
            if not any(os.path.exists(filepath) for filepath in self._managed_artifacts()):
                return True

            for filepath in self._managed_artifacts():
                if os.path.exists(filepath):
                    self._copy_artifact(filepath, filepath + ".bak")

            os.makedirs(self.history_dir, exist_ok=True)
            backup_folder = os.path.join(self.history_dir, f"version_{datetime.now().strftime('%Y%m%d_%H%M%S')}")
            os.makedirs(backup_folder, exist_ok=True)

            for filepath in self._managed_artifacts():
                if os.path.exists(filepath):
                    self._copy_artifact(filepath, os.path.join(backup_folder, os.path.basename(filepath)))

            self.logger.info(f"Versionado de modelos creado en: {backup_folder}")
            return True
        except Exception as exc:
            self.logger.exception("Could not create the model backup before replacement.")
            return False

    @staticmethod
    def _atomic_pickle_dump(value, filepath: str) -> None:
        target = Path(filepath)
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary_path = None
        try:
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp", delete=False) as stream:
                temporary_path = Path(stream.name)
                pickle.dump(value, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary_path, target)
        finally:
            if temporary_path and temporary_path.exists():
                temporary_path.unlink()

    @staticmethod
    def _atomic_json_dump(value: dict, filepath: str) -> None:
        target = Path(filepath)
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary_path = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, prefix=f".{target.name}.", suffix=".tmp", delete=False) as stream:
                temporary_path = Path(stream.name)
                json.dump(value, stream, indent=2, ensure_ascii=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary_path, target)
        finally:
            if temporary_path and temporary_path.exists():
                temporary_path.unlink()

    def restore_backup(self) -> Tuple[bool, str]:
        with self.file_lock:
            try:
                if not any(os.path.exists(filepath + ".bak") for filepath in self._managed_artifacts()):
                    return False, "No hay una copia de seguridad disponible para restaurar."

                for filepath in self._managed_artifacts():
                    backup = filepath + ".bak"
                    if os.path.exists(backup):
                        self._copy_artifact(backup, filepath)

                self.logger.info("Modelo restaurado desde backup.")
                return True, "Copia de seguridad restaurada correctamente."
            except Exception as exc:
                self.logger.error(f"Error critico al restaurar backup: {exc}")
                return False, f"Error critico al restaurar backup: {exc}"

    def _build_model(self, algorithm: str, sample_count: int):
        from sklearn.ensemble import RandomForestClassifier
        from sklearn.neural_network import MLPClassifier
        from sklearn.svm import SVC

        if algorithm == "svm":
            return SVC(kernel="rbf", probability=True, C=10, gamma="scale", class_weight="balanced")

        if algorithm == "mlp":
            return MLPClassifier(
                hidden_layer_sizes=(256, 128, 64),
                max_iter=500,
                early_stopping=True,
                random_state=42,
            )

        dynamic_estimators = 25 if sample_count < 5000 else 50
        dynamic_depth = 10 if sample_count < 5000 else 15
        return RandomForestClassifier(
            n_estimators=dynamic_estimators,
            max_depth=dynamic_depth,
            min_samples_split=5,
            class_weight="balanced",
            random_state=42,
            n_jobs=-1,
        )

    def _build_tensorflow_model(self, input_features: int, class_count: int, tf):
        regularizer = tf.keras.regularizers.l2(0.0005)
        model = tf.keras.Sequential(
            [
                tf.keras.layers.Input(shape=(input_features,)),
                tf.keras.layers.Dense(256, activation="relu", kernel_regularizer=regularizer),
                tf.keras.layers.BatchNormalization(),
                tf.keras.layers.Dropout(0.25),
                tf.keras.layers.Dense(128, activation="relu", kernel_regularizer=regularizer),
                tf.keras.layers.BatchNormalization(),
                tf.keras.layers.Dropout(0.20),
                tf.keras.layers.Dense(64, activation="relu", kernel_regularizer=regularizer),
                tf.keras.layers.Dropout(0.10),
                tf.keras.layers.Dense(class_count, activation="softmax"),
            ]
        )
        model.compile(
            optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
            loss="sparse_categorical_crossentropy",
            metrics=["accuracy"],
        )
        return model

    def _train_tensorflow_model(
        self,
        X_train,
        X_validation,
        X_test,
        y_train,
        y_validation,
        y_test,
        X,
        y,
        X_combined,
        y_combined,
        scaler,
        removed_anomalies: int,
        raw_train_samples: int,
        dataset_sha256: str,
        start_time: float,
    ) -> Tuple[bool, str]:
        try:
            os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
            import tensorflow as tf
            from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
            from sklearn.preprocessing import LabelEncoder
            from sklearn.utils.class_weight import compute_class_weight
        except ImportError:
            return (
                False,
                "TensorFlow no esta instalado. Ejecuta `pip install -r requirements.txt` y vuelve a entrenar.",
            )

        tf.get_logger().setLevel("ERROR")
        tf.keras.utils.set_random_seed(42)

        labels_sorted = sorted(np.unique(y_combined).tolist())
        encoder = LabelEncoder()
        encoder.fit(labels_sorted)
        class_weights = compute_class_weight(
            class_weight="balanced",
            classes=np.arange(len(labels_sorted)),
            y=encoder.transform(y_train),
        )
        class_weight_map = {index: float(weight) for index, weight in enumerate(class_weights)}

        model = self._build_tensorflow_model(X_train.shape[1], len(labels_sorted), tf)
        epochs = int(os.getenv("SIGNBRIDGE_TF_EPOCHS", "80"))
        batch_size = int(os.getenv("SIGNBRIDGE_TF_BATCH_SIZE", "64"))
        callbacks = [
            tf.keras.callbacks.EarlyStopping(
                monitor="val_accuracy",
                patience=10,
                mode="max",
                restore_best_weights=True,
            ),
            tf.keras.callbacks.ReduceLROnPlateau(
                monitor="val_loss",
                factor=0.5,
                patience=4,
                min_lr=0.00005,
            ),
        ]

        history = model.fit(
            X_train,
            encoder.transform(y_train),
            validation_data=(X_validation, encoder.transform(y_validation)),
            epochs=epochs,
            batch_size=batch_size,
            callbacks=callbacks,
            class_weight=class_weight_map,
            verbose=0,
        )

        probabilities = model.predict(X_test, verbose=0)
        y_pred = encoder.inverse_transform(np.argmax(probabilities, axis=1))
        accuracy = accuracy_score(y_test, y_pred) * 100

        report_dict = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
        matrix = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()

        if not self._create_backups():
            return False, "No se pudo respaldar el modelo activo; no se reemplazó ningún artefacto."
        model_path = Path(self.tensorflow_model_file)
        model_path.parent.mkdir(parents=True, exist_ok=True)
        temporary_model = model_path.with_name(f".{model_path.stem}.pending.keras")
        try:
            model.save(temporary_model)
            os.replace(temporary_model, model_path)
        finally:
            if temporary_model.exists():
                temporary_model.unlink()
        self._atomic_pickle_dump(scaler, self.scaler_file)

        training_seconds = round(time.time() - start_time, 2)
        best_val_accuracy = max(history.history.get("val_accuracy", [0.0]))
        metadata = {
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "algorithm": "tensorflow",
            "model_backend": "tensorflow",
            "model_type": "TensorFlowKeras",
            "model_file": self.tensorflow_model_file,
            "features": int(X.shape[1]),
            "samples": int(len(y)),
            "processed_samples": int(len(X_combined)),
            "classes": labels_sorted,
            "class_counts": {str(k): int(v) for k, v in dict(zip(*np.unique(y, return_counts=True))).items()},
            "accuracy": round(float(accuracy) / 100, 4),
            "accuracy_percent": round(float(accuracy), 2),
            "precision_global_porcentaje": round(float(accuracy), 2),
            "validation_accuracy_percent": round(float(best_val_accuracy) * 100, 2),
            "test_samples": int(len(y_test)),
            "train_samples": int(raw_train_samples),
            "validation_samples": int(len(y_validation)),
            "train_augmented_samples": int(len(y_train)),
            "training_seconds": training_seconds,
            "tiempo_entrenamiento_segundos": training_seconds,
            "removed_anomalies": removed_anomalies,
            "anomalias_eliminadas": removed_anomalies,
            "classification_report": report_dict,
            "confusion_matrix": {"labels": labels_sorted, "matrix": matrix},
            "important_landmarks": {},
            "model_state": "Activo y seguro",
            "dataset_sha256": dataset_sha256,
            "evaluation_method": "Entrenamiento, validacion y prueba estratificados sobre muestras originales; aumento y escalado ajustado solo en entrenamiento.",
            "evaluation_status": "holdout_provisional_single_signer_metadata_unavailable",
            "test_is_external": False,
            "training_config": {
                "epochs_requested": epochs,
                "epochs_completed": len(history.history.get("loss", [])),
                "batch_size": batch_size,
                "early_stopping": True,
                "reduce_lr_on_plateau": True,
                "augmentation_factor": 4,
                "validation_fraction_of_training_and_validation": round(len(y_validation) / (len(y_validation) + raw_train_samples), 4),
            },
            "seguridad_firmas": {
                "tensorflow_model_sha256": self._generate_file_hash(self.tensorflow_model_file),
                "scaler_sha256": self._generate_file_hash(self.scaler_file),
            },
        }
        metadata["artifact_integrity"] = create_artifact_integrity(
            {"model": self.tensorflow_model_file, "scaler": self.scaler_file},
            self.integrity_key,
        )
        self._atomic_json_dump(metadata, self.metadata_file)

        self.logger.info(f"Entrenamiento TensorFlow completado en {training_seconds}s. Precision: {accuracy:.2f}%.")
        return True, f"Modelo TensorFlow entrenado con {len(y)} muestras y precision {accuracy:.2f}%."

    def train_model(self, algorithm: str = "random_forest") -> Tuple[bool, str]:
        with self.file_lock:
            if (
                not self.integrity_key
                or len(self.integrity_key.encode("utf-8")) < 32
                or self.integrity_key.upper().startswith(("REPLACE_", "CHANGE_ME", "TODO"))
            ):
                return False, "Configure SIGNBRIDGE_MODEL_INTEGRITY_KEY antes de entrenar o sustituir modelos."
            if algorithm not in MODEL_REGISTRY:
                return False, f"Algoritmo no valido. Opciones: {', '.join(sorted(MODEL_REGISTRY))}."

            if not os.path.isfile(self.csv_file):
                return False, "No hay datos en la base de datos. Usa el modulo de captura primero."

            self.logger.info(f"Iniciando entrenamiento con algoritmo={algorithm}.")
            start_time = time.time()
            dataset_sha256 = self._generate_file_hash(self.csv_file)
            if dataset_sha256 == "HASH_ERROR":
                return False, "No se pudo verificar la integridad del dataset; no se inició el entrenamiento."

            try:
                import pandas as pd
                from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

                data = pd.read_csv(self.csv_file).dropna()
                if data.empty or data.shape[1] < 2:
                    return False, "El dataset esta vacio o no tiene columnas de landmarks."

                label_col = "clase" if "clase" in data.columns else data.columns[0]
                X_df = data.drop(columns=[label_col])
                X_df = X_df.apply(pd.to_numeric, errors="coerce")
                data = data.loc[np.isfinite(X_df).all(axis=1)].copy()
                X = X_df.loc[data.index].values.astype(np.float32)
                y = data[label_col].astype(str).str.upper().values

                if X.shape[1] not in ALLOWED_LANDMARK_LENGTHS:
                    return False, f"El dataset tiene {X.shape[1]} features; se esperaban 63 o 126."

                class_counts = pd.Series(y).value_counts()
                valid_classes = class_counts[class_counts >= 5].index
                if len(valid_classes) < len(class_counts):
                    removed = sorted(set(class_counts.index) - set(valid_classes))
                    self.logger.warning(f"Auto-poda: clases con menos de 5 muestras ignoradas: {removed}")
                    mask = pd.Series(y).isin(valid_classes).values
                    X = X[mask]
                    y = y[mask]

                if len(np.unique(y)) < 2:
                    return False, "Se necesitan al menos 2 senas validas para entrenar."

                prepared = prepare_training_data(X, y, include_validation=algorithm == "tensorflow")
                X_train, X_test = prepared.X_train, prepared.X_test
                y_train, y_test = prepared.y_train, prepared.y_test
                scaler = prepared.scaler
                removed_anomalies = prepared.removed_anomalies
                X_combined, y_combined = X_train, y_train
                raw_train_samples = int(len(prepared.train_indices))

                if algorithm == "tensorflow":
                    return self._train_tensorflow_model(
                        X_train,
                        prepared.X_validation,
                        X_test,
                        y_train,
                        prepared.y_validation,
                        y_test,
                        X,
                        y,
                        X_combined,
                        y_combined,
                        scaler,
                        removed_anomalies,
                        raw_train_samples,
                        dataset_sha256,
                        start_time,
                    )

                model = self._build_model(algorithm, len(X_combined))
                model.fit(X_train, y_train)
                if hasattr(model, "n_jobs"):
                    model.n_jobs = 1

                y_pred = model.predict(X_test)
                accuracy = accuracy_score(y_test, y_pred) * 100

                labels_sorted = sorted(pd.Series(y_combined).unique().tolist())
                report_dict = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
                matrix = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()

                top_features_xai = {}
                if hasattr(model, "feature_importances_"):
                    importances = model.feature_importances_
                    top_indices = np.argsort(importances)[-5:][::-1]
                    top_features_xai = {f"Landmark_{i}": round(float(importances[i]), 4) for i in top_indices}

                if not self._create_backups():
                    return False, "No se pudo respaldar el modelo activo; no se reemplazó ningún artefacto."
                self._atomic_pickle_dump(model, self.model_file)
                self._atomic_pickle_dump(scaler, self.scaler_file)

                training_seconds = round(time.time() - start_time, 2)
                metadata = {
                    "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "algorithm": algorithm,
                    "model_backend": "sklearn",
                    "model_type": type(model).__name__,
                    "model_file": self.model_file,
                    "features": int(X.shape[1]),
                    "samples": int(len(y)),
                    "processed_samples": int(len(y_combined)),
                    "classes": labels_sorted,
                    "class_counts": pd.Series(y).value_counts().to_dict(),
                    "accuracy": round(float(accuracy) / 100, 4),
                    "accuracy_percent": round(float(accuracy), 2),
                    "precision_global_porcentaje": round(float(accuracy), 2),
                    "test_samples": int(len(y_test)),
                    "train_samples": raw_train_samples,
                    "validation_samples": int(len(prepared.validation_indices)),
                    "train_augmented_samples": int(len(y_train)),
                    "training_seconds": training_seconds,
                    "tiempo_entrenamiento_segundos": training_seconds,
                    "removed_anomalies": removed_anomalies,
                    "anomalias_eliminadas": removed_anomalies,
                    "classification_report": report_dict,
                    "confusion_matrix": {"labels": labels_sorted, "matrix": matrix},
                    "important_landmarks": top_features_xai,
                    "model_state": "Activo y seguro",
                    "dataset_sha256": dataset_sha256,
                    "evaluation_method": "Estratificada 80/20 sobre muestras originales; aumento y escalado solo en entrenamiento.",
                    "evaluation_status": "holdout_provisional_single_signer_metadata_unavailable",
                    "test_is_external": False,
                    "training_config": {
                        "augmentation_factor": prepared.augmentation_factor,
                        "augmentation_scope": "training_only",
                        "random_state": 42,
                    },
                    "seguridad_firmas": {
                        "modelo_sha256": self._generate_file_hash(self.model_file),
                        "scaler_sha256": self._generate_file_hash(self.scaler_file),
                    },
                }
                metadata["artifact_integrity"] = create_artifact_integrity(
                    {"model": self.model_file, "scaler": self.scaler_file},
                    self.integrity_key,
                )
                self._atomic_json_dump(metadata, self.metadata_file)

                self.logger.info(f"Entrenamiento completado en {training_seconds}s. Precision: {accuracy:.2f}%.")
                return True, f"Modelo {algorithm} entrenado con {len(y)} muestras y precision {accuracy:.2f}%."
            except Exception as exc:
                self.logger.exception("Model training failed")
                return False, "El entrenamiento falló. Revise el registro local del backend."
            finally:
                gc.collect()

    def reset_data(self) -> Tuple[bool, str]:
        self.logger.info("Iniciando el restablecimiento del dataset y los modelos activos.")
        with self.file_lock:
            try:
                active_files = [Path(self.csv_file), *(Path(item) for item in self._managed_artifacts())]
                existing_files = [path for path in active_files if path.exists()]
                backup_dir = None
                if existing_files:
                    backup_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
                    backup_dir = Path(self.csv_file).parent / "reset_backups" / backup_id
                    backup_dir.mkdir(parents=True, exist_ok=False)
                    for filepath in existing_files:
                        self._copy_artifact(str(filepath), str(backup_dir / filepath.name))

                for filepath in active_files:
                    self._remove_artifact(filepath)
                return True, f"Dataset y modelos activos restablecidos; respaldo: {backup_dir.name if backup_dir else 'no necesario'}."
            except Exception:
                self.logger.exception("Dataset/model reset failed")
                return False, "No se pudo restablecer el dataset y los modelos activos."
