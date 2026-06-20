import csv
import gc
import hashlib
import json
import logging
import os
import pickle
import shutil
import threading
import time
from datetime import datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import List, Tuple

import numpy as np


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
    ) -> None:
        self.csv_file = csv_file
        self.model_file = model_file
        self.scaler_file = scaler_file
        self.tensorflow_model_file = tensorflow_model_file or str(Path(model_file).with_suffix(".keras"))
        self.metadata_file = "model_info.json"
        self.log_file = "system_ai.log"
        self.history_dir = "models_history"
        self.file_lock = threading.Lock()
        self._setup_logging()

    def _setup_logging(self) -> None:
        self.logger = logging.getLogger("SignBridge_AI")
        self.logger.setLevel(logging.INFO)

        if not self.logger.handlers:
            handler = RotatingFileHandler(self.log_file, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8")
            handler.setFormatter(logging.Formatter("%(asctime)s - %(levelname)s - %(message)s"))
            self.logger.addHandler(handler)

    def _generate_file_hash(self, filepath: str) -> str:
        hasher = hashlib.sha256()
        try:
            path = Path(filepath)
            if path.is_dir():
                for child in sorted(p for p in path.rglob("*") if p.is_file()):
                    hasher.update(str(child.relative_to(path)).encode("utf-8"))
                    with open(child, "rb") as f:
                        hasher.update(f.read())
            else:
                with open(path, "rb") as f:
                    hasher.update(f.read())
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

    def _create_backups(self) -> None:
        try:
            if not any(os.path.exists(filepath) for filepath in self._managed_artifacts()):
                return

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
        except Exception as exc:
            self.logger.warning(f"No se pudo crear el versionado de seguridad: {exc}")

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
        X_test,
        y_train,
        y_test,
        X,
        y,
        X_combined,
        y_combined,
        scaler,
        removed_anomalies: int,
        previous_accuracy: float,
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
        y_train_encoded = encoder.transform(y_train)
        y_test_encoded = encoder.transform(y_test)

        class_weights = compute_class_weight(
            class_weight="balanced",
            classes=np.arange(len(labels_sorted)),
            y=y_train_encoded,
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
            y_train_encoded,
            validation_data=(X_test, y_test_encoded),
            epochs=epochs,
            batch_size=batch_size,
            callbacks=callbacks,
            class_weight=class_weight_map,
            verbose=0,
        )

        probabilities = model.predict(X_test, verbose=0)
        y_pred = encoder.inverse_transform(np.argmax(probabilities, axis=1))
        accuracy = accuracy_score(y_test, y_pred) * 100
        degradation = previous_accuracy - accuracy
        if previous_accuracy > 0 and degradation > 5.0:
            return (
                False,
                f"Entrenamiento abortado: el nuevo modelo TensorFlow ({accuracy:.2f}%) baja {degradation:.2f}% frente al anterior ({previous_accuracy:.2f}%).",
            )

        report_dict = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
        matrix = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()

        self._create_backups()
        model.save(self.tensorflow_model_file)
        with open(self.scaler_file, "wb") as f:
            pickle.dump(scaler, f)

        training_seconds = round(time.time() - start_time, 2)
        best_val_accuracy = max(history.history.get("val_accuracy", [0.0]))
        metadata = {
            "trained_at": datetime.now().isoformat(timespec="seconds"),
            "fecha_entrenamiento": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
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
            "train_samples": int(len(y_train)),
            "training_seconds": training_seconds,
            "tiempo_entrenamiento_segundos": training_seconds,
            "removed_anomalies": removed_anomalies,
            "anomalias_eliminadas": removed_anomalies,
            "classification_report": report_dict,
            "confusion_matrix": {"labels": labels_sorted, "matrix": matrix},
            "important_landmarks": {},
            "model_state": "Activo y seguro",
            "training_config": {
                "epochs_requested": epochs,
                "epochs_completed": len(history.history.get("loss", [])),
                "batch_size": batch_size,
                "early_stopping": True,
                "reduce_lr_on_plateau": True,
            },
            "seguridad_firmas": {
                "tensorflow_model_sha256": self._generate_file_hash(self.tensorflow_model_file),
                "scaler_sha256": self._generate_file_hash(self.scaler_file),
            },
        }
        with open(self.metadata_file, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2, ensure_ascii=False)

        self.logger.info(f"Entrenamiento TensorFlow completado en {training_seconds}s. Precision: {accuracy:.2f}%.")
        return True, f"Modelo TensorFlow entrenado con {len(y)} muestras y precision {accuracy:.2f}%."

    def _previous_accuracy(self) -> float:
        if not os.path.exists(self.metadata_file):
            return 0.0

        try:
            with open(self.metadata_file, "r", encoding="utf-8") as f:
                old_meta = json.load(f)
            return float(old_meta.get("precision_global_porcentaje") or old_meta.get("accuracy_percent") or 0.0)
        except Exception as exc:
            self.logger.warning(f"No se pudo leer la precision anterior: {exc}")
            return 0.0

    def train_model(self, algorithm: str = "random_forest") -> Tuple[bool, str]:
        with self.file_lock:
            if algorithm not in MODEL_REGISTRY:
                return False, f"Algoritmo no valido. Opciones: {', '.join(sorted(MODEL_REGISTRY))}."

            if not os.path.isfile(self.csv_file):
                return False, "No hay datos en la base de datos. Usa el modulo de captura primero."

            self.logger.info(f"Iniciando entrenamiento con algoritmo={algorithm}.")
            start_time = time.time()
            previous_accuracy = self._previous_accuracy()

            try:
                import pandas as pd
                from sklearn.ensemble import IsolationForest
                from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
                from sklearn.model_selection import train_test_split
                from sklearn.preprocessing import StandardScaler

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

                removed_anomalies = 0
                if len(X) >= 20:
                    iso_forest = IsolationForest(contamination=0.05, random_state=42, n_jobs=-1)
                    valid_samples = iso_forest.fit_predict(X) != -1
                    removed_anomalies = int((~valid_samples).sum())
                    X = X[valid_samples]
                    y = y[valid_samples]

                noise = np.random.default_rng(42).normal(0, 0.002, X.shape).astype(np.float32)
                X_combined = np.vstack((X, X + noise, X * 1.05, X * 0.95))
                y_combined = np.concatenate((y, y, y, y))

                scaler = StandardScaler()
                X_scaled = scaler.fit_transform(X_combined)
                X_train, X_test, y_train, y_test = train_test_split(
                    X_scaled,
                    y_combined,
                    test_size=0.2,
                    random_state=42,
                    stratify=y_combined,
                )

                if algorithm == "tensorflow":
                    return self._train_tensorflow_model(
                        X_train,
                        X_test,
                        y_train,
                        y_test,
                        X,
                        y,
                        X_combined,
                        y_combined,
                        scaler,
                        removed_anomalies,
                        previous_accuracy,
                        start_time,
                    )

                model = self._build_model(algorithm, len(X_combined))
                model.fit(X_train, y_train)
                if hasattr(model, "n_jobs"):
                    model.n_jobs = 1

                y_pred = model.predict(X_test)
                accuracy = accuracy_score(y_test, y_pred) * 100
                degradation = previous_accuracy - accuracy
                if previous_accuracy > 0 and degradation > 5.0:
                    return (
                        False,
                        f"Entrenamiento abortado: el nuevo modelo ({accuracy:.2f}%) baja {degradation:.2f}% frente al anterior ({previous_accuracy:.2f}%).",
                    )

                labels_sorted = sorted(pd.Series(y_combined).unique().tolist())
                report_dict = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
                matrix = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()

                top_features_xai = {}
                if hasattr(model, "feature_importances_"):
                    importances = model.feature_importances_
                    top_indices = np.argsort(importances)[-5:][::-1]
                    top_features_xai = {f"Landmark_{i}": round(float(importances[i]), 4) for i in top_indices}

                self._create_backups()
                with open(self.model_file, "wb") as f:
                    pickle.dump(model, f)
                with open(self.scaler_file, "wb") as f:
                    pickle.dump(scaler, f)

                training_seconds = round(time.time() - start_time, 2)
                metadata = {
                    "trained_at": datetime.now().isoformat(timespec="seconds"),
                    "fecha_entrenamiento": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    "algorithm": algorithm,
                    "model_backend": "sklearn",
                    "model_type": type(model).__name__,
                    "model_file": self.model_file,
                    "features": int(X.shape[1]),
                    "samples": int(len(y)),
                    "processed_samples": int(len(X_combined)),
                    "classes": labels_sorted,
                    "class_counts": pd.Series(y).value_counts().to_dict(),
                    "accuracy": round(float(accuracy) / 100, 4),
                    "accuracy_percent": round(float(accuracy), 2),
                    "precision_global_porcentaje": round(float(accuracy), 2),
                    "test_samples": int(len(y_test)),
                    "train_samples": int(len(y_train)),
                    "training_seconds": training_seconds,
                    "tiempo_entrenamiento_segundos": training_seconds,
                    "removed_anomalies": removed_anomalies,
                    "anomalias_eliminadas": removed_anomalies,
                    "classification_report": report_dict,
                    "confusion_matrix": {"labels": labels_sorted, "matrix": matrix},
                    "important_landmarks": top_features_xai,
                    "model_state": "Activo y seguro",
                    "seguridad_firmas": {
                        "modelo_sha256": self._generate_file_hash(self.model_file),
                        "scaler_sha256": self._generate_file_hash(self.scaler_file),
                    },
                }
                with open(self.metadata_file, "w", encoding="utf-8") as f:
                    json.dump(metadata, f, indent=2, ensure_ascii=False)

                self.logger.info(f"Entrenamiento completado en {training_seconds}s. Precision: {accuracy:.2f}%.")
                return True, f"Modelo {algorithm} entrenado con {len(y)} muestras y precision {accuracy:.2f}%."
            except Exception as exc:
                self.logger.error(f"Error critico en entrenamiento: {exc}")
                return False, f"Error critico en entrenamiento: {exc}"
            finally:
                gc.collect()

    def reset_data(self) -> Tuple[bool, str]:
        self.logger.info("Iniciando reseteo total del sistema.")
        with self.file_lock:
            try:
                for filepath in (self.csv_file, *self._managed_artifacts()):
                    self._remove_artifact(filepath)
                for filepath in (artifact + ".bak" for artifact in self._managed_artifacts()):
                    self._remove_artifact(filepath)
                return True, "Base de datos, modelos y copias de seguridad eliminados."
            except Exception as exc:
                self.logger.error(f"Error al limpiar datos: {exc}")
                return False, f"Error al limpiar datos: {exc}"
