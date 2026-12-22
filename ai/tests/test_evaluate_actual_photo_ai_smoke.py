from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from ai.pipelines.evaluate_actual_photo_ai_smoke import (
    build_recommendation_cases,
    closet_from_upload_results,
    evaluate_actual_photo_ai_smoke,
)


class ActualPhotoAiSmokeEvaluatorTest(unittest.TestCase):
    def test_passes_with_actual_photo_upload_results_and_virtual_tryon_artifact(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root)
            tryon_path = root / "tryon.jpg"
            write_varied_tryon_image(tryon_path)

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                virtual_tryon_artifact_path=tryon_path,
                require_virtual_tryon_artifact=True,
                min_samples_per_category=1,
            )

            self.assertTrue(report["passed"])
            self.assertEqual(1.0, report["recognition_upload"]["accuracy"])
            self.assertEqual(1.0, report["recognition_upload"]["color_evaluation"]["accuracy"])
            self.assertTrue(report["crop_readiness"]["passed"])
            self.assertEqual(0, report["crop_readiness"]["summary"]["blocked"])
            self.assertFalse(report["recognition_upload"]["category_hints_used"])
            self.assertEqual("image_pixels_only", report["recognition_upload"]["analyzer_input_scope"])
            self.assertGreaterEqual(report["recommendation"]["summary"]["cases"], 5)
            self.assertTrue(report["recommendation_metadata_robustness"]["passed"])
            self.assertEqual(
                report["recommendation"]["summary"]["cases"],
                report["recommendation_metadata_robustness"]["summary"]["cases"],
            )
            self.assertEqual([], report["recommendation_metadata_robustness"]["summary"]["benign_failures"])
            self.assertEqual([], report["recommendation_metadata_robustness"]["summary"]["damaging_not_detected"])
            self.assertTrue(report["virtual_tryon_artifact"]["provided"])

    def test_fails_when_actual_photo_recognition_accuracy_is_too_low(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root, force_wrong_first=True)

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.99,
                min_samples_per_category=1,
            )

            self.assertFalse(report["passed"])
            self.assertIn("actual_photo_accuracy_low", {finding["code"] for finding in report["findings"]})

    def test_fails_when_represented_category_accuracy_is_too_low(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root, force_wrong_first=True)

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.0,
                min_category_accuracy=0.90,
                min_samples_per_category=1,
            )

            self.assertFalse(report["passed"])
            self.assertIn("actual_photo_category_accuracy_low", {finding["code"] for finding in report["findings"]})

    def test_fails_when_actual_photo_color_accuracy_is_too_low(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root, force_wrong_color_first=True)

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.0,
                min_color_accuracy=0.99,
                min_samples_per_category=1,
            )

            self.assertFalse(report["passed"])
            self.assertIn("actual_photo_color_accuracy_low", {finding["code"] for finding in report["findings"]})
            self.assertGreaterEqual(len(report["recognition_upload"]["color_evaluation"]["errors"]), 1)
            self.assertEqual(0, report["recognition_upload"]["color_evaluation"]["weak_label_count"])

    def test_skips_color_error_when_dataset_color_label_lacks_visual_support(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root)
            payload = json.loads(upload_results_path.read_text(encoding="utf-8"))
            weak_label_row = payload["results"][6]
            weak_label_row["color"] = "silver"
            weak_label_row["base_colour"] = "blue"
            Image.new("RGB", (32, 32), "white").save(root / weak_label_row["filename"])
            upload_results_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.0,
                min_color_accuracy=0.99,
                min_samples_per_category=1,
            )

            color_evaluation = report["recognition_upload"]["color_evaluation"]
            self.assertTrue(report["passed"])
            self.assertEqual(1, color_evaluation["weak_label_count"])
            self.assertEqual([], color_evaluation["errors"])
            self.assertEqual("actual_007.jpg", color_evaluation["weak_label_rows"][0]["filename"])
            self.assertEqual("weak", color_evaluation["weak_label_rows"][0]["visual_support"]["status"])

    def test_fails_when_virtual_tryon_artifact_is_near_solid_placeholder(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root)
            tryon_path = root / "blank-tryon.jpg"
            Image.new("RGB", (256, 320), "gray").save(tryon_path)

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                virtual_tryon_artifact_path=tryon_path,
                require_virtual_tryon_artifact=True,
                min_samples_per_category=1,
            )

            self.assertFalse(report["passed"])
            self.assertIn("actual_photo_virtual_tryon_artifact_low_detail", {finding["code"] for finding in report["findings"]})

    def test_fails_when_upload_results_do_not_prove_category_hints_were_blocked(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root)
            payload = json.loads(upload_results_path.read_text(encoding="utf-8"))
            payload["category_hints_used"] = True
            payload["analyzer_input_scope"] = "manifest_row"
            upload_results_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.0,
                min_samples_per_category=1,
            )

            codes = {finding["code"] for finding in report["findings"]}
            self.assertFalse(report["passed"])
            self.assertIn("actual_photo_category_hints_not_blocked", codes)
            self.assertIn("actual_photo_analyzer_input_scope_invalid", codes)

    def test_fails_when_actual_photo_crop_readiness_is_blocked(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest_path, upload_results_path = write_actual_photo_fixture(root)
            payload = json.loads(upload_results_path.read_text(encoding="utf-8"))
            payload["results"][0]["crop_bounds"] = None
            upload_results_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

            report = evaluate_actual_photo_ai_smoke(
                manifest_path=manifest_path,
                upload_results_path=upload_results_path,
                min_accuracy=0.0,
                min_samples_per_category=1,
            )

            self.assertFalse(report["passed"])
            self.assertFalse(report["crop_readiness"]["passed"])
            self.assertIn("actual_photo_crop_readiness_blocked", {finding["code"] for finding in report["findings"]})

    def test_recommendation_cases_prefer_travel_ready_bag_over_generic_classic_bag(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            _manifest_path, upload_results_path = write_actual_photo_fixture(root)
            payload = json.loads(upload_results_path.read_text(encoding="utf-8"))
            payload["results"][10] = row(
                11,
                "bag",
                "bag",
                "Polished classic date handbag",
                "brown",
                "all_season",
                ["classic", "date"],
            )
            payload["results"].append(row(
                14,
                "bag",
                "bag",
                "Outdoor travel crossbody bag",
                "brown",
                "all_season",
                ["casual", "outdoor"],
            ))

            closet = closet_from_upload_results(payload)
            cases = build_recommendation_cases(closet)
            travel_case = next(case for case in cases if case.name == "actual photo travel cloudy mild")

            self.assertIn("bbbbbbbb-0000-4000-8000-000000000014", travel_case.recommended_item_ids)
            self.assertNotIn("bbbbbbbb-0000-4000-8000-000000000011", travel_case.recommended_item_ids)


def write_actual_photo_fixture(
    root: Path,
    force_wrong_first: bool = False,
    force_wrong_color_first: bool = False,
) -> tuple[Path, Path]:
    rows = [
        row(1, "top", "top", "top business minimal classic", "white", "all_season", ["business", "minimal", "classic"]),
        row(2, "bottom", "bottom", "bottom business minimal classic", "navy", "all_season", ["business", "minimal", "classic"]),
        row(3, "shoes", "shoes", "shoes business classic", "black", "all_season", ["business", "classic"]),
        row(4, "outerwear", "outerwear", "outerwear business formal", "black", "winter", ["business", "formal", "classic"]),
        row(5, "top", "top", "top sport", "white", "summer", ["sporty"]),
        row(6, "bottom", "bottom", "bottom sport", "gray", "summer", ["sporty"]),
        row(7, "shoes", "shoes", "shoes sport", "blue", "all_season", ["sporty", "casual"]),
        row(8, "dress", "dress", "dress date business", "black", "all_season", ["date", "formal", "business"]),
        row(9, "top", "top", "top travel casual", "beige", "fall", ["casual", "outdoor"]),
        row(10, "bottom", "bottom", "bottom travel casual", "navy", "all_season", ["casual", "minimal"]),
        row(11, "bag", "bag", "bag travel", "brown", "all_season", ["casual", "outdoor"]),
        row(12, "boots", "boots", "boots business", "black", "winter", ["business", "classic"]),
        row(13, "accessory", "accessory", "watch", "silver", "all_season", ["minimal", "classic"]),
    ]
    if force_wrong_first:
        rows[0]["category"] = "bag"
    if force_wrong_color_first:
        rows[0]["color"] = "orange"

    manifest_items = []
    for item in rows:
        image_path = root / item["filename"]
        Image.new("RGB", (32, 32), "white").save(image_path)
        manifest_items.append({
            "file": str(image_path),
            "filename": item["filename"],
            "expected_category": item["expected_category"],
            "base_colour": item["base_colour"],
            "image_width": 32,
            "image_height": 32,
        })

    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps({"items": manifest_items}, ensure_ascii=False), encoding="utf-8")

    upload_results_path = root / "upload-results.json"
    upload_results_path.write_text(
        json.dumps({
            "analyzer_input_scope": "image_pixels_only",
            "category_hints_used": False,
            "total": len(rows),
            "success_count": len(rows),
            "results": rows,
        }, ensure_ascii=False),
        encoding="utf-8",
    )
    return manifest_path, upload_results_path


def write_varied_tryon_image(path: Path) -> None:
    image = Image.new("RGB", (256, 320), (238, 236, 232))
    for x in range(70, 186):
        for y in range(32, 286):
            shade = (x * 3 + y * 5) % 90
            if y < 118:
                color = (42 + shade // 3, 72 + shade // 2, 128 + shade // 4)
            elif y < 220:
                color = (28 + shade // 4, 30 + shade // 5, 36 + shade // 6)
            else:
                color = (120 + shade // 2, 96 + shade // 3, 74 + shade // 4)
            image.putpixel((x, y), color)
    image.save(path)


def row(
    index: int,
    expected: str,
    category: str,
    title: str,
    color: str,
    season: str,
    tags: list[str],
) -> dict:
    return {
        "index": index,
        "filename": f"actual_{index:03d}.jpg",
        "expected_category": expected,
        "expected_category_used_for_analysis": False,
        "success": True,
        "id": f"bbbbbbbb-0000-4000-8000-{index:012d}",
        "title": title,
        "category": category,
        "color": color,
        "base_colour": color,
        "crop_bounds": {"left": 2, "top": 2, "right": 30, "bottom": 30},
        "quality_flags": [],
        "season": season,
        "style_tags": tags,
    }


if __name__ == "__main__":
    unittest.main()
