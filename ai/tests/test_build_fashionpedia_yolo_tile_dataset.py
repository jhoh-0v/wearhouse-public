from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_fashionpedia_yolo_tile_dataset import build_tile_dataset


class FashionpediaYoloTileDatasetBuilderTest(unittest.TestCase):
    def test_build_tile_dataset_writes_cropped_bbox_labels_and_report(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (200, 200), "white").save(image_root / "look.jpg")
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [{"id": 1, "file_name": "look.jpg", "width": 200, "height": 200}],
                        "categories": [
                            {"id": 10, "name": "hat"},
                            {"id": 20, "name": "shirt, blouse"},
                        ],
                        "annotations": [
                            {"id": 101, "image_id": 1, "category_id": 10, "bbox": [90, 90, 10, 10]},
                            {"id": 102, "image_id": 1, "category_id": 20, "bbox": [20, 40, 80, 100]},
                        ],
                    }
                ),
                encoding="utf-8",
            )

            output_root = root / "tiles"
            report = build_tile_dataset(
                annotations,
                image_root,
                output_root,
                target_categories={"accessory"},
                max_per_category=5,
                tile_scale=4.0,
                min_tile_size=40,
                max_tile_size=80,
            )

            tile_path = output_root / "images" / "train" / "1_look_101.jpg"
            label_path = output_root / "labels" / "train" / "1_look_101.txt"
            self.assertTrue(tile_path.exists())
            self.assertEqual((40, 40), Image.open(tile_path).size)
            self.assertEqual("7 0.500000 0.500000 0.250000 0.250000", label_path.read_text(encoding="utf-8").strip())
            self.assertEqual(1, report["counts"]["accessory"])
            self.assertEqual({"hat": 1}, report["source_label_counts"]["accessory"])
            self.assertEqual({"non_target_category": 1}, report["skipped"])
            self.assertEqual(0.0025, report["original_bbox_statistics"]["accessory"]["median_area_ratio"])
            self.assertEqual(0.0625, report["tile_bbox_statistics"]["accessory"]["median_area_ratio"])
            self.assertEqual(25.0, report["area_ratio_gain"]["accessory"])
            self.assertIn("7: accessory", (output_root / "dataset.yaml").read_text(encoding="utf-8"))

    def test_build_tile_dataset_holds_out_source_images_for_validation(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            for filename in ("a.jpg", "b.jpg"):
                Image.new("RGB", (100, 100), "white").save(image_root / filename)
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [
                            {"id": 1, "file_name": "a.jpg", "width": 100, "height": 100},
                            {"id": 2, "file_name": "b.jpg", "width": 100, "height": 100},
                        ],
                        "categories": [{"id": 10, "name": "hat"}],
                        "annotations": [
                            {"id": 101, "image_id": 1, "category_id": 10, "bbox": [40, 40, 10, 10]},
                            {"id": 102, "image_id": 2, "category_id": 10, "bbox": [40, 40, 10, 10]},
                        ],
                    }
                ),
                encoding="utf-8",
            )

            output_root = root / "tiles"
            report = build_tile_dataset(
                annotations,
                image_root,
                output_root,
                target_categories={"accessory"},
                validation_per_category=1,
                tile_scale=4.0,
                min_tile_size=40,
                max_tile_size=80,
            )

            self.assertEqual(1, report["split_counts"]["val"]["accessory"])
            self.assertEqual(1, report["split_counts"]["train"]["accessory"])
            self.assertTrue((output_root / "images" / "val" / "1_a_101.jpg").exists())
            self.assertTrue((output_root / "images" / "train" / "2_b_102.jpg").exists())
            self.assertIn("val: images/val", (output_root / "dataset.yaml").read_text(encoding="utf-8"))

    def test_build_tile_dataset_excludes_source_images_from_manifest(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            for filename in ("heldout.jpg", "trainable.jpg"):
                Image.new("RGB", (100, 100), "white").save(image_root / filename)
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [
                            {"id": 1, "file_name": "heldout.jpg", "width": 100, "height": 100},
                            {"id": 2, "file_name": "trainable.jpg", "width": 100, "height": 100},
                        ],
                        "categories": [{"id": 10, "name": "hat"}],
                        "annotations": [
                            {"id": 101, "image_id": 1, "category_id": 10, "bbox": [40, 40, 10, 10]},
                            {"id": 102, "image_id": 2, "category_id": 10, "bbox": [40, 40, 10, 10]},
                        ],
                    }
                ),
                encoding="utf-8",
            )
            heldout_manifest = root / "heldout_manifest.json"
            heldout_manifest.write_text(
                json.dumps({"items": [{"original_file": str(image_root / "heldout.jpg"), "expected_category": "accessory"}]}),
                encoding="utf-8",
            )

            output_root = root / "tiles"
            report = build_tile_dataset(
                annotations,
                image_root,
                output_root,
                target_categories={"accessory"},
                exclude_manifests=[heldout_manifest],
                tile_scale=4.0,
                min_tile_size=40,
                max_tile_size=80,
            )

            self.assertEqual(1, report["counts"]["accessory"])
            self.assertEqual(1, report["excluded_image_files"])
            self.assertEqual({"excluded_image_file": 1}, report["skipped"])
            self.assertFalse((output_root / "images" / "train" / "1_heldout_101.jpg").exists())
            self.assertTrue((output_root / "images" / "train" / "2_trainable_102.jpg").exists())


if __name__ == "__main__":
    unittest.main()
