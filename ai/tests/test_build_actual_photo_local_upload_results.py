from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_actual_photo_local_upload_results import build_local_upload_results


class BuildActualPhotoLocalUploadResultsTest(unittest.TestCase):
    def test_builds_upload_results_shape_from_manifest_rows(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_path = root / "jacket.jpg"
            Image.new("RGB", (32, 32), "white").save(image_path)
            manifest = {
                "items": [
                    {
                        "index": 7,
                        "file": str(image_path),
                        "filename": "jacket.jpg",
                        "expected_category": "outerwear",
                        "product_display_name": "Blue Jacket",
                        "article_type": "Jackets",
                    }
                ]
            }

            report = build_local_upload_results(manifest, static_analyzer)

        self.assertEqual("local_precision_pipeline", report["mode"])
        self.assertEqual("image_pixels_only", report["analyzer_input_scope"])
        self.assertFalse(report["category_hints_used"])
        self.assertEqual(1, report["total"])
        self.assertEqual(1, report["success_count"])
        row = report["results"][0]
        self.assertTrue(row["success"])
        self.assertFalse(row["expected_category_used_for_analysis"])
        self.assertEqual("outerwear", row["category"])
        self.assertEqual("Blue Jacket", row["title"])
        self.assertEqual("Jackets", row["article_type"])
        self.assertIn("id", row)

    def test_records_missing_manifest_file_without_crashing(self) -> None:
        report = build_local_upload_results(
            {"items": [{"file": "missing.jpg", "filename": "missing.jpg", "expected_category": "top"}]},
            static_analyzer,
        )

        self.assertEqual(1, report["total"])
        self.assertEqual(0, report["success_count"])
        self.assertFalse(report["results"][0]["success"])
        self.assertEqual("manifest_file_missing", report["results"][0]["error"])


def static_analyzer(path: Path) -> dict:
    return {
        "category": "outerwear",
        "color": "blue",
        "season": "summer",
        "style_tags": ["casual"],
        "subtype": "vest",
        "tryon_slot_hint": "outer_layer_sleeveless",
        "crop_bounds": {"left": 0, "top": 0, "right": 1, "bottom": 1},
        "source_classes": ["top, t-shirt, sweatshirt"],
        "quality_flags": [],
    }


if __name__ == "__main__":
    unittest.main()
