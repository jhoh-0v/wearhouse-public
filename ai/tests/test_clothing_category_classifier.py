import unittest

import numpy as np

from ai.inference.clothing_category_classifier import (
    CANONICAL_CATEGORIES,
    CATEGORY_CLASSIFIER_FEATURE_SCHEMA,
    CATEGORY_CLASSIFIER_VERSION,
    ClothingCategoryClassifier,
    from_mapping,
)


class ClothingCategoryClassifierTest(unittest.TestCase):
    def test_classifier_scores_canonical_category_artifact(self):
        weights = np.zeros((len(CANONICAL_CATEGORIES), 3), dtype=float)
        weights[2] = np.asarray([1.0, 0.0, 0.0])
        artifact = from_mapping({
            "version": CATEGORY_CLASSIFIER_VERSION,
            "feature_schema": CATEGORY_CLASSIFIER_FEATURE_SCHEMA,
            "categories": list(CANONICAL_CATEGORIES),
            "weights": weights.tolist(),
            "bias": [0.0 for _ in CANONICAL_CATEGORIES],
        })
        classifier = ClothingCategoryClassifier(artifact)

        ranked = classifier.ranked(np.asarray([1.0, 0.0, 0.0]))

        self.assertEqual(ranked[0].value, "outerwear")

    def test_classifier_rejects_noncanonical_category_order(self):
        with self.assertRaises(ValueError):
            from_mapping({
                "version": CATEGORY_CLASSIFIER_VERSION,
                "feature_schema": CATEGORY_CLASSIFIER_FEATURE_SCHEMA,
                "categories": ["top", "outerwear"],
                "weights": [[1.0], [0.0]],
                "bias": [0.0, 0.0],
            })


if __name__ == "__main__":
    unittest.main()
