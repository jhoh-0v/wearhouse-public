import unittest

import numpy as np

from ai.inference.clothing_subtype_classifier import (
    ClothingSubtypeClassifier,
    SUBTYPE_PROMPTS,
)
from ai.inference.fashion_siglip_tagger import PromptedLabel, ScoredLabel


class StubRanker:
    def __init__(self, scores: list[ScoredLabel]) -> None:
        self.scores = scores
        self.calls: list[tuple[tuple[str, ...], int]] = []

    def ranked(
        self,
        embedding: np.ndarray,
        labels: list[PromptedLabel],
        limit: int,
    ) -> list[ScoredLabel]:
        self.calls.append((tuple(label.value for label in labels), limit))
        return self.scores[:limit]


class ClothingSubtypeClassifierTest(unittest.TestCase):
    def test_classifies_high_confidence_subtype_and_tryon_slot(self) -> None:
        classifier = ClothingSubtypeClassifier()
        ranker = StubRanker([
            ScoredLabel("ankle_boot", 0.67),
            ScoredLabel("rain_boot", 0.39),
        ])

        result = classifier.classify("boots", np.asarray([1.0, 0.0]), ranker)

        self.assertEqual("ankle_boot", result.subtype)
        self.assertEqual("footwear_high_shaft", result.tryon_slot_hint)
        self.assertEqual(tuple(prompt.value for prompt in SUBTYPE_PROMPTS["boots"]), ranker.calls[0][0])

    def test_rejects_weak_subtype_but_keeps_category_slot_hint(self) -> None:
        classifier = ClothingSubtypeClassifier()
        ranker = StubRanker([
            ScoredLabel("sneaker", 0.39),
            ScoredLabel("loafer", 0.37),
        ])

        result = classifier.classify("shoes", np.asarray([1.0, 0.0]), ranker)

        self.assertIsNone(result.subtype)
        self.assertEqual("footwear_low", result.tryon_slot_hint)
        self.assertEqual(["sneaker", "loafer"], [score.value for score in result.scores])

    def test_maps_romper_to_full_body_pants_tryon_slot(self) -> None:
        classifier = ClothingSubtypeClassifier()
        ranker = StubRanker([
            ScoredLabel("romper", 0.73),
            ScoredLabel("dress", 0.41),
            ScoredLabel("jumpsuit", 0.36),
        ])

        result = classifier.classify("dress", np.asarray([1.0, 0.0]), ranker)

        self.assertEqual("romper", result.subtype)
        self.assertEqual("full_body_pants", result.tryon_slot_hint)

    def test_unknown_category_returns_empty_scores(self) -> None:
        classifier = ClothingSubtypeClassifier()
        ranker = StubRanker([ScoredLabel("sneaker", 0.95)])

        result = classifier.classify(None, np.asarray([1.0, 0.0]), ranker)

        self.assertIsNone(result.subtype)
        self.assertIsNone(result.tryon_slot_hint)
        self.assertEqual([], result.scores)
        self.assertEqual([], ranker.calls)


if __name__ == "__main__":
    unittest.main()
