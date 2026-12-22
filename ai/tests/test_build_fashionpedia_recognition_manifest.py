import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_fashionpedia_recognition_manifest import build_manifest


class FashionpediaRecognitionManifestBuilderTest(unittest.TestCase):
    def test_build_manifest_maps_categories_and_writes_local_crops(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            image_path = image_root / "look.jpg"
            Image.new("RGB", (100, 120), (245, 245, 245)).save(image_path)

            annotations = root / "annotations.json"
            annotations.write_text(json.dumps({
                "images": [{"id": 1, "file_name": "look.jpg"}],
                "categories": [
                    {"id": 10, "name": "shoe"},
                    {"id": 20, "name": "collar"},
                ],
                "annotations": [
                    {
                        "id": 100,
                        "image_id": 1,
                        "category_id": 10,
                        "bbox": [10, 20, 30, 40],
                        "segmentation": [[20, 30, 40, 30, 40, 50, 20, 50]],
                    },
                    {"id": 101, "image_id": 1, "category_id": 20, "bbox": [0, 0, 5, 5]},
                ],
            }), encoding="utf-8")

            output = root / "manifest.json"
            crop_root = root / "crops"
            report = build_manifest(
                annotations,
                image_root,
                output,
                crop_root=crop_root,
            )

            self.assertEqual({"shoes": 1}, report["counts"])
            self.assertEqual({"unmapped_category": 1}, report["skipped"])
            self.assertEqual("shoes", report["items"][0]["expected_category"])
            self.assertEqual(["boots", "shoes"], report["items"][0]["acceptable_categories"])
            self.assertEqual("footwear_low", report["items"][0]["expected_tryon_slot"])
            self.assertEqual("fashionpedia", report["items"][0]["source"])
            self.assertEqual(str(image_path), report["items"][0]["original_file"])
            self.assertEqual("look.jpg", report["items"][0]["source_file_name"])
            self.assertTrue(Path(report["items"][0]["file"]).exists())
            self.assertEqual((30, 40), Image.open(report["items"][0]["file"]).size)
            self.assertEqual(30, report["items"][0]["crop_width"])
            self.assertEqual(40, report["items"][0]["crop_height"])
            self.assertGreater(report["items"][0]["mask_area_ratio"], 0.0)
            self.assertTrue(output.exists())

    def test_build_manifest_skips_missing_images_by_default(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            annotations = root / "annotations.json"
            annotations.write_text(json.dumps({
                "images": [{"id": 1, "file_name": "missing.jpg"}],
                "categories": [{"id": 10, "name": "jacket"}],
                "annotations": [{"id": 100, "image_id": 1, "category_id": 10, "bbox": [1, 2, 30, 40]}],
            }), encoding="utf-8")

            report = build_manifest(
                annotations,
                root / "images",
                root / "manifest.json",
            )

            self.assertEqual([], report["items"])
            self.assertEqual({"missing_image_file": 1}, report["skipped"])

    def test_build_manifest_can_skip_low_quality_crops(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            image_path = image_root / "look.jpg"
            Image.new("RGB", (120, 120), (245, 245, 245)).save(image_path)

            annotations = root / "annotations.json"
            annotations.write_text(json.dumps({
                "images": [{"id": 1, "file_name": "look.jpg"}],
                "categories": [{"id": 10, "name": "shoe"}],
                "annotations": [
                    {
                        "id": 100,
                        "image_id": 1,
                        "category_id": 10,
                        "bbox": [10, 20, 20, 20],
                        "segmentation": [[12, 22, 28, 22, 28, 38, 12, 38]],
                    },
                    {
                        "id": 101,
                        "image_id": 1,
                        "category_id": 10,
                        "bbox": [40, 40, 60, 58],
                        "segmentation": [[42, 42, 96, 42, 96, 94, 42, 94]],
                    },
                ],
            }), encoding="utf-8")

            report = build_manifest(
                annotations,
                image_root,
                root / "manifest.json",
                crop_root=root / "crops",
                max_per_category=1,
                min_crop_short_side=48,
            )

            self.assertEqual({"shoes": 1}, report["counts"])
            self.assertEqual({"crop_short_side_below_threshold": 1}, report["skipped"])
            self.assertEqual(101, report["items"][0]["source_annotation_id"])


if __name__ == "__main__":
    unittest.main()
