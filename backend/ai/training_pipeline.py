from dataclasses import dataclass

import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler


@dataclass
class PreparedTrainingData:
    X_train: np.ndarray
    X_test: np.ndarray
    y_train: np.ndarray
    y_test: np.ndarray
    X_validation: np.ndarray | None
    y_validation: np.ndarray | None
    scaler: StandardScaler
    train_indices: np.ndarray
    test_indices: np.ndarray
    validation_indices: np.ndarray
    removed_anomalies: int
    augmentation_factor: int


def prepare_training_data(
    X,
    y,
    *,
    test_size: float = 0.2,
    random_state: int = 42,
    include_validation: bool = False,
) -> PreparedTrainingData:
    """Split raw examples first; fit filtering and scaling on training data only."""
    X = np.asarray(X, dtype=np.float32)
    y = np.asarray(y).astype(str)
    indices = np.arange(len(y))
    train_indices, test_indices = train_test_split(
        indices,
        test_size=test_size,
        random_state=random_state,
        stratify=y,
    )

    validation_indices = np.array([], dtype=int)
    if include_validation:
        class_count = len(np.unique(y[train_indices]))
        validation_fraction = max(0.2, (class_count + 1) / len(train_indices))
        if validation_fraction >= 0.5:
            raise ValueError("No hay suficientes muestras originales para separar entrenamiento y validación por clase.")
        train_indices, validation_indices = train_test_split(
            train_indices,
            test_size=validation_fraction,
            random_state=random_state,
            stratify=y[train_indices],
        )

    X_train_raw, y_train = X[train_indices], y[train_indices]
    X_test_raw, y_test = X[test_indices], y[test_indices]
    X_validation_raw = X[validation_indices] if include_validation else None
    y_validation = y[validation_indices] if include_validation else None

    removed_anomalies = 0
    if len(X_train_raw) >= 20:
        from sklearn.ensemble import IsolationForest

        inlier_mask = np.ones(len(y_train), dtype=bool)
        for label in np.unique(y_train):
            class_indices = np.flatnonzero(y_train == label)
            if len(class_indices) < 20:
                continue
            class_mask = IsolationForest(
                contamination=0.05,
                random_state=random_state,
                n_jobs=-1,
            ).fit_predict(X_train_raw[class_indices]) != -1
            if int(class_mask.sum()) >= 2:
                inlier_mask[class_indices] = class_mask
        removed_anomalies = int((~inlier_mask).sum())
        X_train_raw, y_train, train_indices = X_train_raw[inlier_mask], y_train[inlier_mask], train_indices[inlier_mask]

    rng = np.random.default_rng(random_state)
    noise = rng.normal(0, 0.002, X_train_raw.shape).astype(np.float32)
    X_train_augmented = np.vstack((X_train_raw, X_train_raw + noise, X_train_raw * 1.05, X_train_raw * 0.95))
    y_train_augmented = np.concatenate((y_train, y_train, y_train, y_train))

    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train_augmented)
    X_test_scaled = scaler.transform(X_test_raw)
    X_validation_scaled = scaler.transform(X_validation_raw) if include_validation else None

    return PreparedTrainingData(
        X_train=X_train_scaled,
        X_test=X_test_scaled,
        y_train=y_train_augmented,
        y_test=y_test,
        X_validation=X_validation_scaled,
        y_validation=y_validation,
        scaler=scaler,
        train_indices=train_indices,
        test_indices=test_indices,
        validation_indices=validation_indices,
        removed_anomalies=removed_anomalies,
        augmentation_factor=4,
    )
