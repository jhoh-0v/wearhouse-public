import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.audit_recognition_manifest import audit_manifest


class RecognitionManifestAuditTest(unittest.TestCase):
    def test_audit_passes_local_manifest_with_allowed_missing_categories(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            top = root / "top.jpg"
            bottom = root / "bottom.jpg"
            Image.new("RGB", (8, 8), "white").save(top)
            Image.new("RGB", (8, 8), "black").save(bottom)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "source": "test",
                "source_license": "local_test_fixture",
                "items": [
                    {
                        "file": str(top),
                        "expected_category": "top",
                        "expected_subtype": "shirt",
                        "expected_tryon_slot": "upper_body",
                    },
                    {
                        "file": str(bottom),
                        "expected_category": "bottom",
                        "expected_subtype": "trousers",
                        "expected_tryon_slot": "lower_body",
                    },
                ],
            }), encoding="utf-8")

            report = audit_manifest(
                manifest,
                min_samples_per_category=1,
                required_categories=("top", "bottom", "boots"),
                allow_missing_categories=("boots",),
                min_crop_short_side=1,
            )

            self.assertTrue(report["passed"])
            self.assertEqual(1, report["counts"]["top"])
            self.assertEqual(1, report["counts"]["bottom"])
            self.assertEqual(1.0, report["subtype"]["coverage"])
            self.assertEqual(1.0, report["tryon_slot"]["coverage"])
            self.assertIn("allowed_missing_category", {finding["code"] for finding in report["findings"]})

    def test_audit_reports_invalid_category_missing_file_and_license(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "items": [
                    {"file": str(root / "missing.jpg"), "expected_category": "helmet"},
                    {"expected_category": "top"},
                ],
            }), encoding="utf-8")

            report = audit_manifest(
                manifest,
                min_samples_per_category=0,
                required_categories=(),
                min_crop_short_side=1,
            )

            self.assertFalse(report["passed"])
            codes = {finding["code"] for finding in report["findings"]}
            self.assertIn("invalid_expected_category", codes)
            self.assertIn("missing_image_file", codes)
            self.assertIn("missing_file_path", codes)
            self.assertIn("missing_source_license", codes)

    def test_audit_reports_duplicate_items_and_warns_duplicate_paths(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image = root / "item.jpg"
            Image.new("RGB", (8, 8), "white").save(image)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "source": "test",
                "source_license": "local_test_fixture",
                "items": [
                    {
                        "file": str(image),
                        "expected_category": "top",
                        "source": "fashionpedia",
                        "source_annotation_id": 10,
                    },
                    {
                        "file": str(image),
                        "expected_category": "top",
                        "source": "fashionpedia",
                        "source_annotation_id": 10,
                    },
                ],
            }), encoding="utf-8")

            report = audit_manifest(
                manifest,
                min_samples_per_category=0,
                required_categories=(),
                min_crop_short_side=1,
            )

            self.assertFalse(report["passed"])
            codes = {finding["code"] for finding in report["findings"]}
            self.assertIn("duplicate_manifest_item", codes)
            self.assertIn("duplicate_image_path", codes)

    def test_audit_blocks_insufficient_required_category_samples(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image = root / "top.jpg"
            Image.new("RGB", (8, 8), "white").save(image)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "source": "test",
                "source_license": "local_test_fixture",
                "items": [{"file": str(image), "expected_category": "top"}],
            }), encoding="utf-8")

            report = audit_manifest(
                manifest,
                min_samples_per_category=2,
                required_categories=("top",),
                min_crop_short_side=1,
            )

            self.assertFalse(report["passed"])
            self.assertIn("insufficient_category_samples", {finding["code"] for finding in report["findings"]})

    def test_audit_blocks_tiny_crops_and_reports_low_mask_coverage(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image = root / "tiny.jpg"
            Image.new("RGB", (32, 40), "white").save(image)
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps({
                "source": "test",
                "source_license": "local_test_fixture",
                "items": [
                    {
                        "file": str(image),
                        "expected_category": "shoes",
                        "mask_area_ratio": 0.08,
                    }
                ],
            }), encoding="utf-8")

            report = audit_manifest(
                manifest,
                min_samples_per_category=0,
                required_categories=(),
                min_crop_short_side=48,
                min_mask_area_ratio=0.18,
            )

            self.assertFalse(report["passed"])
            codes = {finding["code"] for finding in report["findings"]}
            self.assertIn("crop_too_small_for_quality_gate", codes)
            self.assertIn("low_mask_coverage", codes)


if __name__ == "__main__":
    unittest.main()
