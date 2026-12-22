from __future__ import annotations

import unittest

import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds, DetectedRegion
from ai.pipelines.virtual_tryon_garment_extraction import VirtualTryOnGarmentExtractor


class StubDetector:
    def __init__(self, detections: list[DetectedRegion]) -> None:
        self._detections = detections

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        return self._detections


class VirtualTryOnGarmentExtractorTest(unittest.TestCase):
    def test_extract_normalizes_garment_to_transparent_canvas(self) -> None:
        mask = self._mask(120, 100, CropBounds(left=40, top=20, right=86, bottom=76))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=40, top=20, right=86, bottom=76),
                    confidence=0.95,
                    class_name="jacket",
                    mask=mask,
                )
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (120, 100), color=(245, 245, 245))
        for x in range(40, 86):
            for y in range(20, 76):
                image.putpixel((x, y), (170, 205, 215))

        result = extractor.extract(image, category_hint="outerwear")

        self.assertEqual("outerwear", result.category)
        self.assertEqual((256, 256), result.image.size)
        self.assertEqual("RGBA", result.image.mode)
        self.assertGreater(result.visible_ratio, 0.03)
        self.assertLess(result.visible_ratio, 0.55)
        self.assertEqual(["jacket"], result.source_classes)

    def test_extract_expands_matching_open_outerwear_panel(self) -> None:
        seed = self._mask(140, 110, CropBounds(left=80, top=20, right=112, bottom=86))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=80, top=20, right=112, bottom=86),
                    confidence=0.92,
                    class_name="jacket",
                    mask=seed,
                )
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (140, 110), color=(245, 245, 245))

        for x in range(28, 54):
            for y in range(25, 88):
                image.putpixel((x, y), (170, 205, 215))
        for x in range(80, 112):
            for y in range(20, 86):
                image.putpixel((x, y), (170, 205, 215))

        result = extractor.extract(image, category_hint="outerwear")

        self.assertLessEqual(result.bounds.left, 22)
        self.assertGreaterEqual(result.bounds.right, 118)

    def test_extract_prefers_confident_outerwear_over_larger_pants(self) -> None:
        jacket = self._mask(180, 220, CropBounds(left=70, top=30, right=120, bottom=120))
        pants = self._mask(180, 220, CropBounds(left=60, top=115, right=132, bottom=210))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=60, top=115, right=132, bottom=210),
                    confidence=0.96,
                    class_name="pants",
                    mask=pants,
                ),
                DetectedRegion(
                    bounds=CropBounds(left=70, top=30, right=120, bottom=120),
                    confidence=0.91,
                    class_name="jacket",
                    mask=jacket,
                ),
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (180, 220), color=(245, 245, 245))

        result = extractor.extract(image)

        self.assertEqual("outerwear", result.category)
        self.assertEqual(["jacket"], result.source_classes)

    def test_extract_keeps_boot_class_separate_for_tryon_preparation(self) -> None:
        boot = self._mask(120, 160, CropBounds(left=46, top=34, right=80, bottom=140))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=46, top=34, right=80, bottom=140),
                    confidence=0.93,
                    class_name="ankle boot",
                    mask=boot,
                )
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (120, 160), color=(245, 245, 245))

        result = extractor.extract(image)

        self.assertEqual("boots", result.category)
        self.assertEqual(["ankle boot"], result.source_classes)

    def test_extract_flags_boot_reference_when_shaft_detail_is_too_small(self) -> None:
        boot = self._mask(160, 220, CropBounds(left=54, top=176, right=118, bottom=204))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=54, top=176, right=118, bottom=204),
                    confidence=0.89,
                    class_name="tall boot",
                    mask=boot,
                )
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (160, 220), color=(245, 245, 245))

        result = extractor.extract(image)

        self.assertEqual("boots", result.category)
        self.assertIn("boot_reference_too_small_for_shaft_preservation", result.warnings)

    def test_extract_flags_source_crop_that_touches_image_edge(self) -> None:
        top = self._mask(120, 160, CropBounds(left=0, top=26, right=54, bottom=118))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=0, top=26, right=54, bottom=118),
                    confidence=0.91,
                    class_name="shirt",
                    mask=top,
                )
            ]
        )
        extractor = VirtualTryOnGarmentExtractor(detector=detector, canvas_size=256)
        image = Image.new("RGB", (120, 160), color=(245, 245, 245))

        result = extractor.extract(image, category_hint="top")

        self.assertIn("source_crop_may_be_truncated", result.warnings)

    def _mask(self, width: int, height: int, bounds: CropBounds) -> np.ndarray:
        mask = np.zeros((height, width), dtype=bool)
        mask[bounds.top : bounds.bottom, bounds.left : bounds.right] = True
        return mask


if __name__ == "__main__":
    unittest.main()
