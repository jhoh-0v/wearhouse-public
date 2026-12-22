from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_fashionpedia_yolo_dataset import (
    YOLO_CATEGORIES,
    build_dataset,
)


class FashionpediaYoloDatasetBuilderTest(unittest.TestCase):
    def test_build_dataset_writes_bbox_labels_and_yaml(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            image_path = image_root / "look.jpg"
            Image.new("RGB", (100, 200), "white").save(image_path)
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [{"id": 1, "file_name": "look.jpg", "width": 100, "height": 200}],
                        "categories": [
                            {"id": 10, "name": "shirt, blouse"},
                            {"id": 20, "name": "hat"},
                            {"id": 30, "name": "collar"},
                        ],
                        "annotations": [
                            {"id": 100, "image_id": 1, "category_id": 10, "bbox": [10, 20, 30, 40]},
                            {"id": 101, "image_id": 1, "category_id": 20, "bbox": [40, 5, 20, 15]},
                            {"id": 102, "image_id": 1, "category_id": 30, "bbox": [1, 1, 2, 2]},
                        ],
                    }
                ),
                encoding="utf-8",
            )

            output_root = root / "yolo"
            report = build_dataset(
                annotations,
                image_root,
                output_root,
                max_per_category=2,
            )

            self.assertEqual(2, report["items"])
            self.assertEqual(1, report["image_files"])
            self.assertEqual(1, report["counts"]["top"])
            self.assertEqual(1, report["counts"]["accessory"])
            self.assertEqual({"hat": 1}, report["source_label_counts"]["accessory"])
            self.assertEqual(1, report["bbox_statistics"]["top"]["count"])
            self.assertEqual(0, report["bbox_statistics"]["top"]["tiny_bbox_count"])
            self.assertEqual({"unmapped_category": 1}, report["skipped"])
            self.assertTrue((output_root / "images" / "train" / "1_look.jpg").exists())
            label_lines = (output_root / "labels" / "train" / "1_look.txt").read_text(encoding="utf-8").splitlines()
            self.assertEqual(
                [
                    "0 0.250000 0.200000 0.300000 0.200000",
                    "7 0.500000 0.062500 0.200000 0.075000",
                ],
                label_lines,
            )
            yaml_text = (output_root / "dataset.yaml").read_text(encoding="utf-8")
            self.assertIn("train: images/train", yaml_text)
            self.assertIn("7: accessory", yaml_text)

    def test_build_dataset_can_write_segmentation_labels(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (100, 100), "white").save(image_root / "look.jpg")
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [{"id": 1, "file_name": "look.jpg", "width": 100, "height": 100}],
                        "categories": [{"id": 10, "name": "bag"}],
                        "annotations": [
                            {
                                "id": 100,
                                "image_id": 1,
                                "category_id": 10,
                                "bbox": [10, 20, 30, 40],
                                "segmentation": [[10, 20, 40, 20, 40, 60, 10, 60]],
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )

            output_root = root / "yolo"
            report = build_dataset(
                annotations,
                image_root,
                output_root,
                label_format="segment",
            )

            self.assertEqual(1, report["counts"]["bag"])
            label = (output_root / "labels" / "train" / "1_look.txt").read_text(encoding="utf-8").strip()
            self.assertEqual("6 0.100000 0.200000 0.400000 0.200000 0.400000 0.600000 0.100000 0.600000", label)

    def test_build_dataset_can_hold_out_validation_images_per_category(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            for filename in ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]:
                Image.new("RGB", (100, 100), "white").save(image_root / filename)
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [
                            {"id": 1, "file_name": "a.jpg", "width": 100, "height": 100},
                            {"id": 2, "file_name": "b.jpg", "width": 100, "height": 100},
                            {"id": 3, "file_name": "c.jpg", "width": 100, "height": 100},
                            {"id": 4, "file_name": "d.jpg", "width": 100, "height": 100},
                        ],
                        "categories": [
                            {"id": 10, "name": "shirt, blouse"},
                            {"id": 20, "name": "hat"},
                        ],
                        "annotations": [
                            {"id": 101, "image_id": 1, "category_id": 10, "bbox": [10, 10, 30, 30]},
                            {"id": 102, "image_id": 2, "category_id": 10, "bbox": [10, 10, 30, 30]},
                            {"id": 103, "image_id": 3, "category_id": 20, "bbox": [10, 10, 30, 30]},
                            {"id": 104, "image_id": 4, "category_id": 20, "bbox": [10, 10, 30, 30]},
                        ],
                    }
                ),
                encoding="utf-8",
            )

            output_root = root / "yolo"
            report = build_dataset(
                annotations,
                image_root,
                output_root,
                max_per_category=2,
                validation_per_category=1,
            )

            self.assertEqual(2, report["validation_image_files"])
            self.assertEqual(1, report["split_counts"]["val"]["top"])
            self.assertEqual(1, report["split_counts"]["val"]["accessory"])
            self.assertEqual(1, report["split_counts"]["train"]["top"])
            self.assertEqual(1, report["split_counts"]["train"]["accessory"])
            self.assertEqual({"shirt, blouse": 1}, report["split_source_label_counts"]["val"]["top"])
            self.assertEqual({"hat": 1}, report["split_source_label_counts"]["val"]["accessory"])
            self.assertTrue((output_root / "images" / "train" / "2_b.jpg").exists())
            self.assertTrue((output_root / "images" / "val" / "1_a.jpg").exists())
            self.assertIn("val: images/val", (output_root / "dataset.yaml").read_text(encoding="utf-8"))

    def test_build_dataset_removes_stale_split_files_before_rewriting(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (100, 100), "white").save(image_root / "fresh.jpg")
            annotations = root / "annotations.json"
            annotations.write_text(
                json.dumps(
                    {
                        "images": [{"id": 1, "file_name": "fresh.jpg", "width": 100, "height": 100}],
                        "categories": [{"id": 10, "name": "shirt, blouse"}],
                        "annotations": [{"id": 101, "image_id": 1, "category_id": 10, "bbox": [10, 10, 30, 30]}],
                    }
                ),
                encoding="utf-8",
            )
            output_root = root / "yolo"
            stale_image_dir = output_root / "images" / "train"
            stale_label_dir = output_root / "labels" / "train"
            stale_image_dir.mkdir(parents=True)
            stale_label_dir.mkdir(parents=True)
            (stale_image_dir / "stale.jpg").write_text("not an image", encoding="utf-8")
            (stale_label_dir / "stale.txt").write_text("0 0.5 0.5 0.1 0.1\n", encoding="utf-8")

            build_dataset(annotations, image_root, output_root)

            self.assertFalse((stale_image_dir / "stale.jpg").exists())
            self.assertFalse((stale_label_dir / "stale.txt").exists())
            self.assertTrue((stale_image_dir / "1_fresh.jpg").exists())
            self.assertTrue((stale_label_dir / "1_fresh.txt").exists())

    def test_yolo_categories_keep_canonical_order_with_boots_reserved(self) -> None:
        self.assertEqual(
            ("top", "bottom", "outerwear", "dress", "shoes", "boots", "bag", "accessory"),
            YOLO_CATEGORIES,
        )


if __name__ == "__main__":
    unittest.main()
