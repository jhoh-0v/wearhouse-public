from __future__ import annotations

import unittest
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

from ai.inference.representative_cropper import (
    CropBounds,
    DEFAULT_YOLO_CONFIDENCE_THRESHOLD,
    DetectedRegion,
    RepresentativeCropper,
    YoloFashionpediaDetector,
)


class StubDetector:
    def __init__(self, detections: list[DetectedRegion]) -> None:
        self._detections = detections
        self.detect_calls = 0

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        self.detect_calls += 1
        return self._detections


class RepresentativeCropperTest(unittest.TestCase):
    def test_crop_uses_yolo_detection_bounds_with_padding(self) -> None:
        mask = self._mask(100, 100, CropBounds(left=20, top=20, right=60, bottom=70))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=20, top=20, right=60, bottom=70),
                    confidence=0.90,
                    class_name="shirt",
                    mask=mask,
                )
            ]
        )
        cropper = RepresentativeCropper(detector=detector)

        image = Image.new("RGB", (100, 100), color=(255, 0, 0))
        crop, bounds = cropper.crop(image, category_hint="top")

        self.assertEqual(1, detector.detect_calls)
        self.assertEqual(CropBounds(left=9, top=9, right=71, bottom=81), bounds)
        self.assertEqual((62, 72), crop.size)
        self.assertEqual("RGBA", crop.mode)
        self.assertEqual(0, crop.getpixel((0, 0))[3])
        self.assertEqual((255, 0, 0, 255), crop.getpixel((13, 13)))

    def test_crop_expands_open_outerwear_by_nearby_matching_color(self) -> None:
        selected_mask = self._mask(120, 100, CropBounds(left=65, top=20, right=95, bottom=80))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=65, top=20, right=95, bottom=80),
                    confidence=0.95,
                    class_name="jacket",
                    mask=selected_mask,
                )
            ]
        )
        cropper = RepresentativeCropper(detector=detector)

        image = Image.new("RGB", (120, 100), color=(245, 245, 245))
        for x in range(20, 46):
            for y in range(25, 76):
                image.putpixel((x, y), (170, 205, 215))
        for x in range(65, 96):
            for y in range(20, 81):
                image.putpixel((x, y), (170, 205, 215))

        crop, bounds = cropper.crop(image, category_hint="outerwear")

        self.assertLessEqual(bounds.left, 12)
        self.assertGreaterEqual(bounds.right, 102)
        self.assertEqual("RGBA", crop.mode)
        self.assertGreater(crop.getpixel((25 - bounds.left, 50 - bounds.top))[3], 180)

    def test_crop_falls_back_to_classical_focus_when_yolo_detects_nothing(self) -> None:
        detector = StubDetector([])
        cropper = RepresentativeCropper(detector=detector)

        image = Image.new("RGB", (100, 100), color=(255, 255, 255))
        crop, bounds = cropper.crop(image)

        self.assertEqual(1, detector.detect_calls)
        self.assertEqual(CropBounds(left=12, top=8, right=88, bottom=90), bounds)
        self.assertEqual((76, 82), crop.size)

    def test_crop_falls_back_when_category_hint_has_no_matching_detection(self) -> None:
        mask = self._mask(100, 100, CropBounds(left=20, top=10, right=80, bottom=50))
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=20, top=10, right=80, bottom=50),
                    confidence=0.95,
                    class_name="jacket",
                    mask=mask,
                )
            ]
        )
        cropper = RepresentativeCropper(detector=detector)

        image = Image.new("RGB", (100, 100), color=(255, 255, 255))
        crop, bounds = cropper.crop(image, category_hint="bottom")

        self.assertEqual(1, detector.detect_calls)
        self.assertEqual(CropBounds(left=18, top=40, right=82, bottom=96), bounds)
        self.assertEqual((64, 56), crop.size)

    def test_yolo_detector_honors_explicit_cpu_device_env(self) -> None:
        from unittest.mock import patch

        detector = YoloFashionpediaDetector()

        with patch.dict("os.environ", {"WEARHOUSE_AI_DEVICE": "cpu"}):
            self.assertEqual("cpu", detector._selected_device())

        with patch.dict("os.environ", {"WEARHOUSE_AI_DEVICE": "auto"}):
            self.assertIsNone(detector._selected_device())

    def test_yolo_detector_uses_low_default_confidence_and_allows_env_override(self) -> None:
        from unittest.mock import patch

        self.assertEqual(DEFAULT_YOLO_CONFIDENCE_THRESHOLD, YoloFashionpediaDetector()._confidence_threshold)

        with patch.dict("os.environ", {"WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD": "0.12"}):
            self.assertEqual(0.12, YoloFashionpediaDetector()._confidence_threshold)

        with patch.dict("os.environ", {"WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD": "bad-value"}):
            self.assertEqual(0.2, YoloFashionpediaDetector(confidence_threshold=0.2)._confidence_threshold)

    def test_yolo_detector_loads_explicit_local_model_path_without_huggingface_download(self) -> None:
        from unittest.mock import patch

        loaded_paths: list[str] = []

        class FakeYOLO:
            def __init__(self, path: str) -> None:
                loaded_paths.append(path)

        local_weights = Path("ai/.local_data/fashionpedia/runs/detect/train/weights/best.pt")
        detector = YoloFashionpediaDetector(model_path=local_weights)

        with patch.dict("sys.modules", {"ultralytics": SimpleNamespace(YOLO=FakeYOLO)}):
            model = detector._load_model()

        self.assertIsInstance(model, FakeYOLO)
        self.assertEqual([str(local_weights)], loaded_paths)

    def test_yolo_detector_accepts_local_model_path_from_env(self) -> None:
        from unittest.mock import patch

        local_weights = Path("ai/.local_data/fashionpedia/runs/detect/train/weights/best.pt")

        with patch.dict("os.environ", {"WEARHOUSE_YOLO_MODEL_PATH": str(local_weights)}):
            detector = YoloFashionpediaDetector()

        self.assertEqual(local_weights, detector._model_path)

    def _mask(self, width: int, height: int, bounds: CropBounds):
        import numpy as np

        mask = np.zeros((height, width), dtype=bool)
        mask[bounds.top : bounds.bottom, bounds.left : bounds.right] = True
        return mask


if __name__ == "__main__":
    unittest.main()
