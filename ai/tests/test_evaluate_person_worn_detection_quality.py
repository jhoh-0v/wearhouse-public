from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.inference.representative_cropper import CropBounds, DetectedRegion
from ai.pipelines.evaluate_person_worn_detection_quality import (
    AuxiliaryCategoryRegionDetector,
    TiledRegionDetector,
    axis_starts,
    best_match,
    category_for_class,
    evaluate_examples,
    iou,
    load_manifest,
)


class StubDetector:
    def __init__(self, detections: list[DetectedRegion]) -> None:
        self._detections = detections
        self.detect_calls = 0

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        self.detect_calls += 1
        return self._detections


class StubCategoryRefiner:
    def __init__(self, refined_category: str | None) -> None:
        self._refined_category = refined_category
        self.calls: list[tuple[tuple[int, int], str | None]] = []

    def refine(self, image: Image.Image, detection: DetectedRegion, raw_category: str | None) -> str | None:
        self.calls.append((image.size, raw_category))
        return self._refined_category


class SequenceDetector:
    def __init__(self, detections_by_call: list[list[DetectedRegion]]) -> None:
        self._detections_by_call = detections_by_call
        self.detect_calls = 0
        self.image_sizes: list[tuple[int, int]] = []

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        self.image_sizes.append(image.size)
        index = self.detect_calls
        self.detect_calls += 1
        if index >= len(self._detections_by_call):
            return []
        return self._detections_by_call[index]


class PersonWornDetectionQualityEvaluationTest(unittest.TestCase):
    def test_load_manifest_requires_original_file_and_bbox(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            original = root / "look.jpg"
            Image.new("RGB", (100, 120), "white").save(original)
            manifest = root / "manifest.json"
            manifest.write_text(
                json.dumps(
                    {
                        "items": [
                            {
                                "original_file": str(original),
                                "file": str(root / "crop.jpg"),
                                "expected_category": "top",
                                "bbox": [10, 20, 30, 40],
                            },
                            {
                                "file": str(root / "crop-only.jpg"),
                                "expected_category": "top",
                                "bbox": [10, 20, 30, 40],
                            },
                        ]
                    }
                ),
                encoding="utf-8",
            )

            examples = load_manifest(manifest)

            self.assertEqual(1, len(examples))
            self.assertEqual(original, examples[0].original_image_path)
            self.assertEqual(CropBounds(10, 20, 40, 60), examples[0].expected_bounds)

    def test_best_match_accepts_compatible_category_with_enough_overlap(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        example = PersonWornDetectionExample(
            original_image_path=Path("look.jpg"),
            expected_category="shoes",
            expected_bounds=CropBounds(10, 20, 50, 80),
            filename="look.jpg",
            metadata={"acceptable_categories": ["shoes", "boots"]},
        )
        match = best_match(
            example,
            [
                DetectedRegion(
                    bounds=CropBounds(12, 22, 48, 78),
                    confidence=0.88,
                    class_name="ankle boot",
                )
            ],
            iou_threshold=0.20,
        )

        self.assertTrue(match.matched)
        self.assertEqual("boots", match.predicted_category)

    def test_best_match_can_use_crop_refined_category_for_coarse_footwear_detection(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        example = PersonWornDetectionExample(
            original_image_path=Path("look.jpg"),
            expected_category="boots",
            expected_bounds=CropBounds(10, 20, 50, 90),
            filename="look.jpg",
            metadata={},
        )
        refiner = StubCategoryRefiner("boots")
        match = best_match(
            example,
            [
                DetectedRegion(
                    bounds=CropBounds(12, 22, 48, 88),
                    confidence=0.88,
                    class_name="shoe",
                )
            ],
            iou_threshold=0.20,
            image=Image.new("RGB", (100, 120), "white"),
            category_refiner=refiner,
        )

        self.assertTrue(match.matched)
        self.assertEqual("shoes", match.raw_predicted_category)
        self.assertEqual("boots", match.category_refinement)
        self.assertEqual("boots", match.predicted_category)
        self.assertEqual([((100, 120), "shoes")], refiner.calls)

    def test_evaluate_examples_groups_same_original_image_detection_once(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        with TemporaryDirectory() as tmp:
            original = Path(tmp) / "look.jpg"
            Image.new("RGB", (100, 120), "white").save(original)
            examples = [
                PersonWornDetectionExample(original, "top", CropBounds(10, 20, 50, 80), "look.jpg", {}),
                PersonWornDetectionExample(original, "bottom", CropBounds(30, 70, 70, 110), "look.jpg", {}),
            ]
            detector = StubDetector(
                [
                    DetectedRegion(CropBounds(12, 22, 48, 78), 0.9, "shirt"),
                    DetectedRegion(CropBounds(30, 72, 68, 110), 0.8, "pants"),
                ]
            )

            report = evaluate_examples(
                examples,
                detector,
                min_recall=1.0,
                min_category_recall=1.0,
                min_samples_per_category=0,
                iou_threshold=0.20,
            )

        self.assertTrue(report["passed"])
        self.assertEqual(1, detector.detect_calls)
        self.assertEqual(1.0, report["recall"])
        self.assertEqual(1.0, report["region_recall"])

    def test_evaluate_examples_reports_low_iou_failures(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        with TemporaryDirectory() as tmp:
            original = Path(tmp) / "look-low-iou.jpg"
            Image.new("RGB", (100, 120), "white").save(original)
            examples = [PersonWornDetectionExample(original, "top", CropBounds(10, 20, 50, 80), "look.jpg", {})]
            detector = StubDetector([DetectedRegion(CropBounds(70, 20, 95, 80), 0.9, "shirt")])

            report = evaluate_examples(
                examples,
                detector,
                min_recall=1.0,
                min_category_recall=1.0,
                min_samples_per_category=0,
                iou_threshold=0.20,
            )

            self.assertFalse(report["passed"])
            self.assertEqual(0.0, report["region_recall"])
            self.assertEqual({"low_iou": 1}, report["reason_counts"])
            self.assertEqual("top", report["errors"][0]["region_predicted"])
            self.assertEqual("shirt", report["errors"][0]["region_source_class"])
            self.assertEqual(CropBounds(70, 20, 95, 80), self._bounds_from_dict(report["errors"][0]["region_detected_bounds"]))

    def test_evaluate_examples_reports_dominant_category_confusion_pairs(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        with TemporaryDirectory() as tmp:
            original = Path(tmp) / "look-wrong-category.jpg"
            Image.new("RGB", (100, 120), "white").save(original)
            examples = [PersonWornDetectionExample(original, "top", CropBounds(10, 20, 50, 80), "look.jpg", {})]
            detector = StubDetector([DetectedRegion(CropBounds(12, 22, 48, 78), 0.9, "pants")])

            report = evaluate_examples(
                examples,
                detector,
                min_recall=0.0,
                min_category_recall=0.0,
                min_samples_per_category=0,
                iou_threshold=0.20,
            )

            self.assertFalse(report["passed"])
            self.assertEqual(
                [{"count": 1, "expected": "top", "predicted": "bottom", "ratio": 1.0}],
                report["category_confusion_pairs"],
            )
            self.assertEqual(
                [{"count": 1, "expected": "top", "predicted": "bottom", "reason": "no_compatible_category_detection", "ratio": 1.0}],
                report["failure_pairs"],
            )
            self.assertEqual("dominant_category_confusion_pair_above_threshold", report["findings"][0]["code"])

    def test_evaluate_examples_summarizes_crop_refinement_enabled_matches(self) -> None:
        from ai.pipelines.evaluate_person_worn_detection_quality import PersonWornDetectionExample

        with TemporaryDirectory() as tmp:
            original = Path(tmp) / "look-boots.jpg"
            Image.new("RGB", (100, 120), "white").save(original)
            examples = [PersonWornDetectionExample(original, "boots", CropBounds(10, 20, 50, 90), "look.jpg", {})]
            detector = StubDetector([DetectedRegion(CropBounds(12, 22, 48, 88), 0.88, "shoe")])

            report = evaluate_examples(
                examples,
                detector,
                min_recall=1.0,
                min_category_recall=1.0,
                min_samples_per_category=0,
                iou_threshold=0.20,
                category_refiner=StubCategoryRefiner("boots"),
            )

            self.assertTrue(report["passed"])
            self.assertEqual(
                {
                    "changed_category": 1,
                    "enabled_matches": 1,
                    "rows_with_raw_category": 1,
                    "rows_with_refinement": 1,
                },
                report["refinement_summary"],
            )
            self.assertEqual([], report["category_confusion_pairs"])

    def test_auxiliary_detector_adds_only_allowed_categories(self) -> None:
        image = Image.new("RGB", (100, 100), "white")
        primary = StubDetector([DetectedRegion(CropBounds(10, 10, 30, 30), 0.9, "shirt")])
        auxiliary = StubDetector(
            [
                DetectedRegion(CropBounds(40, 40, 55, 55), 0.8, "accessory"),
                DetectedRegion(CropBounds(60, 60, 80, 80), 0.8, "bag"),
            ]
        )
        detector = AuxiliaryCategoryRegionDetector(primary, auxiliary, {"accessory"})

        detections = detector.detect(image)

        self.assertEqual(["shirt", "accessory"], [detection.class_name for detection in detections])
        self.assertEqual(1, primary.detect_calls)
        self.assertEqual(1, auxiliary.detect_calls)

    def test_auxiliary_detector_skips_overlapping_duplicate_regions(self) -> None:
        image = Image.new("RGB", (100, 100), "white")
        primary = StubDetector([DetectedRegion(CropBounds(10, 10, 50, 50), 0.9, "shirt")])
        auxiliary = StubDetector([DetectedRegion(CropBounds(12, 12, 48, 48), 0.8, "top")])
        detector = AuxiliaryCategoryRegionDetector(primary, auxiliary, {"top"})

        detections = detector.detect(image)

        self.assertEqual(["shirt"], [detection.class_name for detection in detections])

    def test_tiled_detector_translates_tile_coordinates_to_original_image(self) -> None:
        image = Image.new("RGB", (100, 100), "white")
        base = SequenceDetector(
            [
                [DetectedRegion(CropBounds(5, 5, 15, 15), 0.9, "hat")],
                [DetectedRegion(CropBounds(5, 5, 15, 15), 0.8, "hat")],
                [],
                [],
            ]
        )
        detector = TiledRegionDetector(base, tile_size=50, overlap=0.0)

        detections = detector.detect(image)

        self.assertEqual(4, base.detect_calls)
        self.assertEqual([(50, 50), (50, 50), (50, 50), (50, 50)], base.image_sizes)
        self.assertEqual(
            [CropBounds(5, 5, 15, 15), CropBounds(55, 5, 65, 15)],
            [detection.bounds for detection in detections],
        )

    def test_tiled_detector_can_pad_translated_tiny_detections(self) -> None:
        image = Image.new("RGB", (100, 100), "white")
        base = SequenceDetector([[DetectedRegion(CropBounds(10, 10, 20, 20), 0.9, "hat")]])
        detector = TiledRegionDetector(base, tile_size=50, overlap=0.0, padding_ratio=1.0)

        detections = detector.detect(image)

        self.assertEqual(CropBounds(0, 0, 30, 30), detections[0].bounds)

    def test_axis_starts_covers_trailing_edge(self) -> None:
        self.assertEqual([0, 30, 60], axis_starts(length=100, tile_length=40, step=30))
        self.assertEqual([0], axis_starts(length=30, tile_length=40, step=20))

    def test_category_for_class_and_iou(self) -> None:
        self.assertEqual("top", category_for_class("top"))
        self.assertEqual("bottom", category_for_class("bottom"))
        self.assertEqual("accessory", category_for_class("accessory"))
        self.assertEqual("outerwear", category_for_class("double-breasted blazer"))
        self.assertEqual("boots", category_for_class("boots"))
        self.assertEqual("boots", category_for_class("rain boot"))
        self.assertEqual("shoes", category_for_class("shoes"))
        self.assertEqual("shoes", category_for_class("sneaker"))
        self.assertAlmostEqual(0.142857, iou(CropBounds(0, 0, 20, 20), CropBounds(10, 10, 30, 30)), places=5)

    def _bounds_from_dict(self, value: dict[str, int]) -> CropBounds:
        return CropBounds(value["left"], value["top"], value["right"], value["bottom"])


if __name__ == "__main__":
    unittest.main()
