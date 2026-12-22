from __future__ import annotations

import unittest

import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.representative_clothing_analysis import (
    CATEGORY_LABELS,
    MATERIAL_LABELS,
    PATTERN_LABELS,
    SEASON_LABELS,
    STYLE_LABELS,
    RepresentativeClothingAnalysisPipeline,
)


class StubCropper:
    def __init__(self, bounds: CropBounds) -> None:
        self._bounds = bounds

    def crop(self, image: Image.Image, category_hint: str | None = None) -> tuple[Image.Image, CropBounds]:
        return image.crop((self._bounds.left, self._bounds.top, self._bounds.right, self._bounds.bottom)), self._bounds


class StubTagger:
    def __init__(self) -> None:
        self.image_embedding_calls = 0
        self.top1_calls: list[tuple[tuple[str, ...], float]] = []
        self.topk_calls: list[tuple[tuple[str, ...], int, float]] = []

    def image_embedding(self, image: Image.Image) -> np.ndarray:
        self.image_embedding_calls += 1
        return np.asarray([1.0, 0.0], dtype=np.float32)

    def classify_top1_from_embedding(
        self,
        embedding: np.ndarray,
        labels: list[str],
        threshold: float,
    ) -> str | None:
        self.top1_calls.append((tuple(labels), threshold))

        if tuple(labels) == tuple(CATEGORY_LABELS):
            return "top"
        if tuple(labels) == tuple(SEASON_LABELS):
            return "summer"
        if tuple(labels) == tuple(MATERIAL_LABELS):
            return "cotton"
        if tuple(labels) == tuple(PATTERN_LABELS):
            return "solid"
        return None

    def classify_topk_from_embedding(
        self,
        embedding: np.ndarray,
        labels: list[str],
        top_k: int,
        threshold: float,
    ) -> list[str]:
        self.topk_calls.append((tuple(labels), top_k, threshold))

        if tuple(labels) == tuple(STYLE_LABELS):
            return ["casual", "minimal"]
        return []


class RepresentativeClothingAnalysisPipelineTest(unittest.TestCase):
    def test_style_labels_match_v1_controlled_vocabulary(self) -> None:
        self.assertEqual(
            [
                "casual",
                "minimal",
                "formal",
                "business",
                "classic",
                "street",
                "sporty",
                "outdoor",
                "vintage",
                "date",
            ],
            STYLE_LABELS,
        )

    def test_analyze_reuses_single_image_embedding(self) -> None:
        bounds = CropBounds(left=0, top=0, right=6, bottom=6)
        tagger = StubTagger()
        pipeline = RepresentativeClothingAnalysisPipeline(
            cropper=StubCropper(bounds),
            tagger=tagger,
        )

        image = Image.new("RGB", (8, 8), color=(220, 20, 60))
        output = pipeline.analyze(image)

        self.assertEqual(1, tagger.image_embedding_calls)
        self.assertEqual("top", output.category)
        self.assertEqual("summer", output.season)
        self.assertEqual("cotton", output.material)
        self.assertEqual("solid", output.pattern)
        self.assertEqual(["casual", "minimal"], output.style_tags)
        self.assertEqual("red", output.color)
        self.assertEqual(bounds, output.crop_bounds)
        self.assertEqual((6, 6), output.crop_image.size)
        self.assertEqual(4, len(tagger.top1_calls))
        self.assertEqual(1, len(tagger.topk_calls))

    def test_analyze_skips_hint_classification_calls(self) -> None:
        bounds = CropBounds(left=0, top=0, right=6, bottom=6)
        tagger = StubTagger()
        pipeline = RepresentativeClothingAnalysisPipeline(
            cropper=StubCropper(bounds),
            tagger=tagger,
        )

        image = Image.new("RGB", (8, 8), color=(220, 20, 60))
        output = pipeline.analyze(image, category_hint="dress", season_hint="winter")

        self.assertEqual(1, tagger.image_embedding_calls)
        self.assertEqual("dress", output.category)
        self.assertEqual("winter", output.season)
        self.assertEqual(2, len(tagger.top1_calls))
        self.assertEqual(tuple(MATERIAL_LABELS), tagger.top1_calls[0][0])
        self.assertEqual(tuple(PATTERN_LABELS), tagger.top1_calls[1][0])


if __name__ == "__main__":
    unittest.main()
