from __future__ import annotations

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES
from ai.pipelines.build_fashion_product_actual_photo_manifest import build_manifest


class FashionProductActualPhotoManifestBuilderTest(unittest.TestCase):
    def test_builds_balanced_manifest_with_neutral_filenames_and_color_metadata(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            report = build_manifest(
                output_path=root / "manifest.json",
                image_root=root / "images",
                dataset_name="unit-fashion-products",
                samples_per_category=1,
                max_scan_rows=100,
                rows=fashion_product_rows(),
            )

            self.assertEqual({category: 1 for category in CANONICAL_CATEGORIES}, report["counts"])
            self.assertEqual({}, report["undercovered"])
            self.assertEqual(
                "product_photo_category_and_color_smoke_not_person_worn_release_evidence",
                report["evaluation_scope"],
            )
            self.assertEqual(8, len(report["items"]))

            first = report["items"][0]
            self.assertEqual("top", first["expected_category"])
            self.assertEqual("unit-fashion-products", first["source"])
            self.assertEqual("Blue", first["base_colour"])
            self.assertEqual("upper_body", first["expected_tryon_slot"])
            self.assertNotIn("top", first["filename"])
            self.assertTrue(Path(first["file"]).exists())
            self.assertEqual((24, 32), Image.open(first["file"]).size)

            boots = next(item for item in report["items"] if item["expected_category"] == "boots")
            self.assertEqual("footwear_high_shaft", boots["expected_tryon_slot"])
            self.assertEqual("boot", boots["expected_subtype"])

    def test_raises_when_required_category_is_undercovered(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaisesRegex(ValueError, "Not enough fashion product samples"):
                build_manifest(
                    output_path=root / "manifest.json",
                    image_root=root / "images",
                    samples_per_category=1,
                    max_scan_rows=100,
                    rows=[fashion_product_row(1, "Shirts", "Topwear", "Apparel", "Blue shirt", "Blue")],
                )

    def test_can_write_undercovered_report_when_allowed(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            report = build_manifest(
                output_path=root / "manifest.json",
                image_root=root / "images",
                samples_per_category=1,
                max_scan_rows=100,
                allow_undercoverage=True,
                rows=[fashion_product_row(1, "Shirts", "Topwear", "Apparel", "Blue shirt", "Blue")],
            )

            self.assertEqual({"top": 1}, report["counts"])
            self.assertIn("boots", report["undercovered"])
            self.assertTrue((root / "manifest.json").exists())

    def test_skips_rows_without_color_metadata_by_default(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            report = build_manifest(
                output_path=root / "manifest.json",
                image_root=root / "images",
                samples_per_category=1,
                max_scan_rows=100,
                allow_undercoverage=True,
                rows=[fashion_product_row(1, "Shirts", "Topwear", "Apparel", "Blue shirt", "")],
            )

            self.assertEqual([], report["items"])
            self.assertEqual(1, report["stats"]["skipped"]["missing_color_metadata"])


def fashion_product_rows() -> list[dict]:
    return [
        fashion_product_row(1, "Shirts", "Topwear", "Apparel", "Blue shirt", "Blue"),
        fashion_product_row(2, "Jeans", "Bottomwear", "Apparel", "Black jeans", "Black"),
        fashion_product_row(3, "Jackets", "Topwear", "Apparel", "Gray jacket", "Grey"),
        fashion_product_row(4, "Dresses", "Dress", "Apparel", "Red dress", "Red"),
        fashion_product_row(5, "Casual Shoes", "Shoes", "Footwear", "White casual shoes", "White"),
        fashion_product_row(6, "Boots", "Shoes", "Footwear", "Brown leather boots", "Brown"),
        fashion_product_row(7, "Handbags", "Bags", "Accessories", "Beige handbag", "Beige"),
        fashion_product_row(8, "Watches", "Watches", "Accessories", "Silver watch", "Silver"),
    ]


def fashion_product_row(
    item_id: int,
    article_type: str,
    sub_category: str,
    master_category: str,
    product_display_name: str,
    base_colour: str,
) -> dict:
    return {
        "id": item_id,
        "articleType": article_type,
        "subCategory": sub_category,
        "masterCategory": master_category,
        "productDisplayName": product_display_name,
        "baseColour": base_colour,
        "usage": "Casual",
        "gender": "Unisex",
        "image": Image.new("RGB", (24, 32), (120, 130, 140)),
    }


if __name__ == "__main__":
    unittest.main()
