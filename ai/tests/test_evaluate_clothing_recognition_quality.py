import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.evaluate_clothing_recognition_quality import (
    ManifestCropExtractor,
    RecognitionPrediction,
    evaluate_examples,
    is_tryon_slot_compatible,
    load_checkpoint_rows,
    load_manifest,
    select_examples,
)


class ClothingRecognitionQualityEvaluationTest(unittest.TestCase):
    def test_load_manifest_accepts_expected_category_items(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_path = root / "top.jpg"
            Image.new("RGB", (8, 8), "white").save(image_path)
            manifest_path = root / "manifest.json"
            manifest_path.write_text(
                '{"items":[{"file":"%s","expected_category":"top"}]}' % str(image_path).replace("\\", "\\\\"),
                encoding="utf-8",
            )

            examples = load_manifest(manifest_path)

            self.assertEqual(len(examples), 1)
            self.assertEqual(examples[0].expected_category, "top")

    def test_manifest_crop_extractor_treats_image_as_item_level_crop(self):
        image = Image.new("RGB", (42, 64), "white")

        result = ManifestCropExtractor().extract(image)

        self.assertEqual("manifest_crop", result.mode)
        self.assertIsNone(result.category)
        self.assertEqual(["manifest_crop"], result.source_classes)
        self.assertEqual((42, 64), result.canvas_size)
        self.assertEqual(1.0, result.visible_ratio)

    def test_evaluate_examples_passes_with_balanced_correct_predictions(self):
        examples = []
        for category in ("top", "bottom"):
            for index in range(2):
                examples.append(_example(category, f"{category}-{index}.jpg"))

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction(example.expected_category, "rectangular_crop", "usable"),
            min_accuracy=1.0,
            min_category_accuracy=1.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=0.1,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(report["accuracy"], 1.0)

    def test_select_examples_can_limit_each_category_for_low_load_smoke_runs(self):
        examples = [
            _example("top", "top-1.jpg"),
            _example("top", "top-2.jpg"),
            _example("bottom", "bottom-1.jpg"),
            _example("bottom", "bottom-2.jpg"),
            _example("outerwear", "outerwear-1.jpg"),
        ]

        selected = select_examples(examples, max_examples_per_category=1)

        self.assertEqual(
            ["top", "bottom", "outerwear"],
            [example.expected_category for example in selected],
        )

    def test_evaluate_examples_can_checkpoint_and_resume_rows(self):
        with TemporaryDirectory() as tmp:
            checkpoint = Path(tmp) / "recognition-progress.jsonl"
            examples = [_example("top", "top.jpg"), _example("bottom", "bottom.jpg")]

            first_report = evaluate_examples(
                examples,
                lambda example: RecognitionPrediction(example.expected_category, "manifest_crop", "usable"),
                min_accuracy=1.0,
                min_category_accuracy=1.0,
                min_samples_per_category=0,
                max_confusion_pair_rate=0.1,
                checkpoint_output=checkpoint,
            )

            self.assertTrue(first_report["passed"])
            self.assertEqual(2, len(load_checkpoint_rows(checkpoint)))

            def fail_if_called(example):
                raise AssertionError("predictor should not be called for completed checkpoint rows")

            resumed_report = evaluate_examples(
                examples,
                fail_if_called,
                min_accuracy=1.0,
                min_category_accuracy=1.0,
                min_samples_per_category=0,
                max_confusion_pair_rate=0.1,
                checkpoint_output=checkpoint,
                resume_from_checkpoint=True,
            )

            self.assertTrue(resumed_report["passed"])
            self.assertEqual(2, resumed_report["correct"])

    def test_evaluate_examples_can_limit_new_predictions_for_incremental_runs(self):
        with TemporaryDirectory() as tmp:
            checkpoint = Path(tmp) / "recognition-progress.jsonl"
            examples = [
                _example("top", "top.jpg"),
                _example("bottom", "bottom.jpg"),
                _example("outerwear", "outerwear.jpg"),
            ]

            first_report = evaluate_examples(
                examples[:1],
                lambda example: RecognitionPrediction(example.expected_category, "manifest_crop", "usable"),
                min_accuracy=0.0,
                min_category_accuracy=0.0,
                min_samples_per_category=0,
                max_confusion_pair_rate=1.0,
                checkpoint_output=checkpoint,
            )
            self.assertTrue(first_report["complete"])

            calls = []

            def predict_once(example):
                calls.append(example.filename)
                return RecognitionPrediction(example.expected_category, "manifest_crop", "usable")

            resumed_report = evaluate_examples(
                examples,
                predict_once,
                min_accuracy=0.0,
                min_category_accuracy=0.0,
                min_samples_per_category=0,
                max_confusion_pair_rate=1.0,
                checkpoint_output=checkpoint,
                resume_from_checkpoint=True,
                max_new_examples=1,
            )

            self.assertEqual(["bottom.jpg"], calls)
            self.assertFalse(resumed_report["complete"])
            self.assertEqual(2, resumed_report["total"])
            self.assertEqual(3, resumed_report["planned_total"])
            self.assertEqual(1, resumed_report["pending_total"])
            self.assertEqual(1, resumed_report["new_examples"])
            self.assertFalse(resumed_report["passed"])
            self.assertIn("partial_evaluation_incomplete", {finding["code"] for finding in resumed_report["findings"]})

    def test_evaluate_examples_can_allow_partial_incremental_report_as_progress_only(self):
        examples = [_example("top", "top.jpg"), _example("bottom", "bottom.jpg")]

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction(example.expected_category, "manifest_crop", "usable"),
            min_accuracy=0.0,
            min_category_accuracy=0.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=1.0,
            max_new_examples=1,
            allow_partial=True,
        )

        self.assertFalse(report["complete"])
        self.assertTrue(report["passed"])
        self.assertIn(
            {"severity": "warning", "code": "partial_evaluation_incomplete", "message": "1 of 2 planned examples are still pending."},
            report["findings"],
        )

    def test_evaluate_examples_blocks_insufficient_category_samples(self):
        examples = [_example("top", "top.jpg")]

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction(example.expected_category),
            min_accuracy=1.0,
            min_category_accuracy=1.0,
            min_samples_per_category=2,
            max_confusion_pair_rate=0.1,
        )

        self.assertFalse(report["passed"])
        self.assertIn("insufficient_category_samples", {finding["code"] for finding in report["findings"]})

    def test_evaluate_examples_reports_confusion_pair_rate(self):
        examples = [_example("top", "top.jpg"), _example("outerwear", "outerwear.jpg")]

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction("top"),
            min_accuracy=0.0,
            min_category_accuracy=0.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=0.25,
        )

        self.assertFalse(report["passed"])
        self.assertIn("confusion_pair_rate_above_threshold", {finding["code"] for finding in report["findings"]})

    def test_evaluate_examples_includes_score_debug_only_when_requested(self):
        examples = [_example("top", "top.jpg")]
        prediction = RecognitionPrediction(
            "bag",
            score_debug={
                "category_scores": {"top": 0.91, "bag": 0.89},
                "classifier_scores": {"top": 0.20, "bag": 0.70},
            },
        )

        default_report = evaluate_examples(
            examples,
            lambda example: prediction,
            min_accuracy=0.0,
            min_category_accuracy=0.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=1.0,
        )
        debug_report = evaluate_examples(
            examples,
            lambda example: prediction,
            min_accuracy=0.0,
            min_category_accuracy=0.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=1.0,
            include_score_debug=True,
        )

        self.assertNotIn("score_debug", default_report["errors"][0])
        self.assertEqual(prediction.score_debug, debug_report["errors"][0]["score_debug"])

    def test_evaluate_examples_allows_manifest_declared_acceptable_categories(self):
        examples = [_example("shoes", "ankle-boot.jpg", acceptable_categories=["shoes", "boots"])]

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction("boots"),
            min_accuracy=1.0,
            min_category_accuracy=1.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=0.1,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(1, report["correct"])

    def test_evaluate_examples_scores_optional_subtype_and_tryon_slot_expectations(self):
        examples = [
            _example(
                "boots",
                "ankle-boot.jpg",
                expected_subtype="ankle_boot",
                expected_tryon_slot="footwear_high_shaft",
            )
        ]

        report = evaluate_examples(
            examples,
            lambda example: RecognitionPrediction(
                "boots",
                predicted_subtype="sneaker",
                tryon_slot_hint="footwear_low",
            ),
            min_accuracy=1.0,
            min_category_accuracy=1.0,
            min_samples_per_category=0,
            max_confusion_pair_rate=0.1,
            min_subtype_accuracy=1.0,
            min_tryon_slot_accuracy=1.0,
        )

        self.assertFalse(report["passed"])
        self.assertEqual(0.0, report["subtype"]["accuracy"])
        self.assertEqual(0.0, report["tryon_slot"]["accuracy"])
        self.assertIn("subtype_accuracy_below_threshold", {finding["code"] for finding in report["findings"]})
        self.assertIn("tryon_slot_accuracy_below_threshold", {finding["code"] for finding in report["findings"]})

    def test_tryon_slot_compatibility_allows_generic_shoe_variants_but_not_boots(self):
        self.assertTrue(is_tryon_slot_compatible("footwear_low", "footwear_heeled"))
        self.assertTrue(is_tryon_slot_compatible("footwear_low", "footwear_open"))
        self.assertFalse(is_tryon_slot_compatible("footwear_low", "footwear_high_shaft"))

    def test_tryon_slot_compatibility_allows_generic_parent_slots(self):
        self.assertTrue(is_tryon_slot_compatible("outer_layer", "outer_layer_long"))
        self.assertTrue(is_tryon_slot_compatible("outer_layer", "outer_layer_sleeveless"))
        self.assertTrue(is_tryon_slot_compatible("lower_body", "lower_body_skirt"))
        self.assertTrue(is_tryon_slot_compatible("full_body", "full_body_pants"))
        self.assertTrue(is_tryon_slot_compatible("carried_item", "carried_item_back"))
        self.assertFalse(is_tryon_slot_compatible("outer_layer_long", "outer_layer"))
        self.assertFalse(is_tryon_slot_compatible("carried_item_back", "carried_item"))


def _example(category, filename, **metadata):
    from ai.pipelines.evaluate_clothing_recognition_quality import RecognitionExample

    return RecognitionExample(Path(filename), category, filename, metadata)


if __name__ == "__main__":
    unittest.main()
