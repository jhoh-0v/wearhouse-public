from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.build_actual_photo_tryon_artifact import (
    build_actual_photo_tryon_artifact,
    reference_image_from_source,
)
from ai.pipelines.evaluate_actual_photo_ai_smoke import assess_virtual_tryon_artifact


class ActualPhotoTryonArtifactBuilderTest(unittest.TestCase):
    def test_builds_visual_artifact_with_outfit_skeleton_and_footwear(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_fixture(root)
            output_path = root / "tryon.jpg"
            report_path = root / "tryon-report.json"

            report = build_actual_photo_tryon_artifact(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                output_path=output_path,
                report_path=report_path,
            )

            self.assertTrue(report["passed"])
            self.assertTrue(report["has_outfit_skeleton"])
            self.assertTrue(report["has_footwear"])
            self.assertEqual(["top", "bottom", "outerwear", "boots", "bag"], report["selected_categories"])
            self.assertEqual(5, report["cropped_reference_images"])
            self.assertEqual(0, report["full_image_reference_fallbacks"])
            self.assertTrue(output_path.exists())
            self.assertTrue(report_path.exists())

            findings: list[dict] = []
            artifact = assess_virtual_tryon_artifact(output_path, True, findings)
            self.assertTrue(artifact["passed"])
            self.assertEqual([], findings)
            self.assertTrue(artifact["visual_quality_passed"])

    def test_falls_back_to_dress_skeleton_when_top_bottom_is_unavailable(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_fixture(root, categories=("dress", "shoes"))
            output_path = root / "tryon.jpg"

            report = build_actual_photo_tryon_artifact(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                output_path=output_path,
            )

            self.assertTrue(report["passed"])
            self.assertTrue(report["has_outfit_skeleton"])
            self.assertTrue(report["has_footwear"])
            self.assertEqual(["dress", "shoes"], report["selected_categories"])
            self.assertEqual(2, report["cropped_reference_images"])

    def test_reference_image_from_source_uses_crop_bounds_when_available(self) -> None:
        source = Image.new("RGB", (40, 40), "red")
        for x in range(10, 30):
            for y in range(12, 32):
                source.putpixel((x, y), (10, 120, 40))

        cropped = reference_image_from_source(
            source,
            {"crop_bounds": {"left": 10, "top": 12, "right": 30, "bottom": 32}},
        )

        self.assertEqual((20, 20), cropped.size)
        self.assertEqual((10, 120, 40), cropped.getpixel((4, 4)))


def write_fixture(root: Path, categories: tuple[str, ...] = ("top", "bottom", "outerwear", "boots", "bag")) -> tuple[Path, Path]:
    manifest_items = []
    results = []
    for index, category in enumerate(categories, start=1):
        filename = f"actual_{index:03d}.jpg"
        image_path = root / filename
        write_category_image(image_path, category)
        manifest_items.append({
            "file": str(image_path),
            "filename": filename,
            "expected_category": category,
            "base_colour": "black",
        })
        results.append({
            "id": f"bbbbbbbb-0000-4000-8000-{index:012d}",
            "filename": filename,
            "success": True,
            "category": category,
            "color": "black",
            "crop_bounds": {
                "left": 10,
                "top": 12,
                "right": 70,
                "bottom": 112,
            },
            "style_tags": ["minimal"],
        })

    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps({"items": manifest_items}, ensure_ascii=False), encoding="utf-8")
    upload_results_path = root / "upload-results.json"
    upload_results_path.write_text(
        json.dumps({"results": results, "category_hints_used": False}, ensure_ascii=False),
        encoding="utf-8",
    )
    return manifest_path, upload_results_path


def write_category_image(path: Path, category: str) -> None:
    palette = {
        "top": (36, 78, 148),
        "bottom": (34, 36, 44),
        "outerwear": (98, 76, 58),
        "dress": (44, 44, 58),
        "boots": (44, 34, 30),
        "shoes": (64, 64, 70),
        "bag": (140, 82, 40),
    }
    image = Image.new("RGB", (80, 120), (246, 246, 244))
    pixels = image.load()
    base = palette[category]
    for x in range(12, 68):
        for y in range(10, 110):
            shade = (x * 5 + y * 3) % 80
            pixels[x, y] = (
                min(255, base[0] + shade // 3),
                min(255, base[1] + shade // 4),
                min(255, base[2] + shade // 5),
            )
    image.save(path)


if __name__ == "__main__":
    unittest.main()
