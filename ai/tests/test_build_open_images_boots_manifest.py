from __future__ import annotations

import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_open_images_boots_manifest import build_manifest


class OpenImagesBootsManifestBuilderTest(unittest.TestCase):
    def test_build_manifest_keeps_only_person_worn_boots_and_writes_crops(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (100, 200), (245, 245, 245)).save(image_root / "worn.jpg")
            Image.new("RGB", (100, 200), (245, 245, 245)).save(image_root / "product.jpg")

            classes = root / "class-descriptions.csv"
            classes.write_text("/m/boot,Boot\n/m/person,Person\n/m/coat,Coat\n", encoding="utf-8")

            boxes = root / "boxes.csv"
            with boxes.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=[
                        "ImageID",
                        "Source",
                        "LabelName",
                        "Confidence",
                        "XMin",
                        "XMax",
                        "YMin",
                        "YMax",
                        "IsOccluded",
                        "IsTruncated",
                        "IsGroupOf",
                        "IsDepiction",
                        "IsInside",
                    ],
                )
                writer.writeheader()
                writer.writerow(self._row("worn", "/m/person", 0.20, 0.80, 0.05, 1.00))
                writer.writerow(self._row("worn", "/m/boot", 0.32, 0.68, 0.66, 0.96))
                writer.writerow(self._row("product", "/m/boot", 0.20, 0.72, 0.20, 0.85))

            report = build_manifest(
                class_descriptions_csv=classes,
                bbox_csv=boxes,
                image_root=image_root,
                output_path=root / "manifest.json",
                crop_root=root / "crops",
            )

            self.assertEqual({"boots": 1}, report["counts"])
            self.assertEqual({"no_person_context": 1}, report["skipped"])
            item = report["items"][0]
            self.assertEqual("boots", item["expected_category"])
            self.assertEqual("ankle_boot", item["expected_subtype"])
            self.assertEqual("footwear_high_shaft", item["expected_tryon_slot"])
            self.assertEqual("open_images_v7", item["source"])
            self.assertTrue(item["person_context"])
            self.assertEqual("Person", item["person_context_category"])
            self.assertEqual([32, 132, 36, 60], item["bbox"])
            self.assertEqual(36, item["crop_short_side"])
            self.assertTrue(Path(item["file"]).exists())
            self.assertEqual((36, 60), Image.open(item["file"]).size)

    def test_build_manifest_can_allow_product_shots_for_cropped_recognition_smoke(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (120, 120), (245, 245, 245)).save(image_root / "boot-only.jpg")
            classes = root / "class-descriptions.csv"
            classes.write_text("LabelName,DisplayName\n/m/boot,Boot\n", encoding="utf-8")
            boxes = root / "boxes.csv"
            with boxes.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=[
                        "ImageID",
                        "Source",
                        "LabelName",
                        "Confidence",
                        "XMin",
                        "XMax",
                        "YMin",
                        "YMax",
                        "IsOccluded",
                        "IsTruncated",
                        "IsGroupOf",
                        "IsDepiction",
                        "IsInside",
                    ],
                )
                writer.writeheader()
                writer.writerow(self._row("boot-only", "/m/boot", 0.20, 0.80, 0.20, 0.80))

            report = build_manifest(
                class_descriptions_csv=classes,
                bbox_csv=boxes,
                image_root=image_root,
                output_path=root / "manifest.json",
                require_person_context=False,
                min_crop_short_side=None,
            )

            self.assertEqual({"boots": 1}, report["counts"])
            self.assertFalse(report["items"][0]["person_context"])

    def _row(self, image_id: str, label: str, xmin: float, xmax: float, ymin: float, ymax: float) -> dict[str, str]:
        return {
            "ImageID": image_id,
            "Source": "xclick",
            "LabelName": label,
            "Confidence": "1",
            "XMin": str(xmin),
            "XMax": str(xmax),
            "YMin": str(ymin),
            "YMax": str(ymax),
            "IsOccluded": "0",
            "IsTruncated": "0",
            "IsGroupOf": "0",
            "IsDepiction": "0",
            "IsInside": "0",
        }


if __name__ == "__main__":
    unittest.main()
