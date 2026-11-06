import unittest

import numpy as np

from backend.ai.training_pipeline import prepare_training_data


class TrainingPipelineTests(unittest.TestCase):
    def test_split_precedes_augmentation_and_scaling(self):
        rng = np.random.default_rng(7)
        class_a = rng.normal(loc=0.0, scale=0.1, size=(15, 4))
        class_b = rng.normal(loc=5.0, scale=0.1, size=(15, 4))
        X = np.vstack((class_a, class_b)).astype(np.float32)
        y = np.array(["A"] * len(class_a) + ["B"] * len(class_b))

        prepared = prepare_training_data(X, y, random_state=42)

        self.assertTrue(set(prepared.train_indices).isdisjoint(set(prepared.test_indices)))
        self.assertEqual(len(prepared.X_train), len(prepared.train_indices) * prepared.augmentation_factor)
        self.assertEqual(len(prepared.X_test), len(prepared.test_indices))
        self.assertEqual(len(prepared.y_test), len(prepared.test_indices))

        train_raw = X[prepared.train_indices]
        noise = np.random.default_rng(42).normal(0, 0.002, train_raw.shape).astype(np.float32)
        augmented = np.vstack((train_raw, train_raw + noise, train_raw * 1.05, train_raw * 0.95))
        np.testing.assert_allclose(prepared.scaler.mean_, augmented.mean(axis=0), rtol=1e-6, atol=1e-6)

    def test_evaluation_examples_are_not_augmented(self):
        X = np.arange(80, dtype=np.float32).reshape(20, 4)
        y = np.array(["A"] * 10 + ["B"] * 10)
        prepared = prepare_training_data(X, y)

        self.assertEqual(prepared.augmentation_factor, 4)
        self.assertEqual(len(prepared.y_train), len(prepared.train_indices) * 4)
        self.assertEqual(len(prepared.y_test), len(prepared.test_indices))

    def test_tensorflow_splits_originals_into_disjoint_train_validation_and_test(self):
        rng = np.random.default_rng(19)
        X = rng.normal(size=(200, 8)).astype(np.float32)
        y = np.array([label for label in ("A", "B") for _ in range(100)])
        prepared = prepare_training_data(X, y, include_validation=True, random_state=42)

        train = set(prepared.train_indices.tolist())
        validation = set(prepared.validation_indices.tolist())
        test = set(prepared.test_indices.tolist())
        self.assertTrue(train.isdisjoint(validation))
        self.assertTrue(train.isdisjoint(test))
        self.assertTrue(validation.isdisjoint(test))
        self.assertEqual(len(prepared.X_train), len(train) * prepared.augmentation_factor)
        self.assertEqual(len(prepared.X_validation), len(validation))
        self.assertEqual(len(prepared.X_test), len(test))

        train_raw = X[prepared.train_indices]
        noise = np.random.default_rng(42).normal(0, 0.002, train_raw.shape).astype(np.float32)
        augmented = np.vstack((train_raw, train_raw + noise, train_raw * 1.05, train_raw * 0.95))
        np.testing.assert_allclose(prepared.scaler.mean_, augmented.mean(axis=0), rtol=1e-6, atol=1e-6)


if __name__ == "__main__":
    unittest.main()
