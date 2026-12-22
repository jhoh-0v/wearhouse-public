from __future__ import annotations

import unittest

from ai.pipelines.evaluate_actual_photo_crop_readiness import assess_actual_photo_crop_readiness


class ActualPhotoCropReadinessTest(unittest.TestCase):
    def test_marks_valid_crop_ready_or_review_without_blocking(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={
                "items": [
                    manifest_item("top.jpg", "top", 120, 160),
                    manifest_item("shoe.jpg", "shoes", 120, 160),
                ]
            },
            upload_results={
                "results": [
                    result_row("top.jpg", "top", {"left": 20, "top": 12, "right": 100, "bottom": 132}),
                    result_row(
                        "shoe.jpg",
                        "shoes",
                        {"left": 18, "top": 96, "right": 102, "bottom": 152},
                        quality_flags=["low_segmentation_confidence"],
                    ),
                ]
            },
            findings=findings,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(2, report["summary"]["rows"])
        self.assertEqual(0, report["summary"]["blocked"])
        self.assertEqual(1, report["summary"]["review"])
        self.assertEqual(2, report["summary"]["provider_dispatch"]["send_to_provider"])
        self.assertEqual("send_to_provider", report["rows"][1]["provider_dispatch"])
        self.assertEqual([], findings)

    def test_blocks_missing_crop_bounds(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("top.jpg", "top", 120, 160)]},
            upload_results={"results": [result_row("top.jpg", "top", None)]},
            findings=findings,
        )

        self.assertFalse(report["passed"])
        self.assertEqual(1, report["summary"]["blocked"])
        self.assertEqual(1, report["summary"]["provider_dispatch"]["blocked"])
        self.assertEqual("blocked", report["rows"][0]["provider_dispatch"])
        self.assertIn("crop_bounds_missing_or_invalid", report["rows"][0]["blocking_reasons"])
        self.assertIn("actual_photo_crop_readiness_blocked", {finding["code"] for finding in findings})

    def test_blocks_shallow_footwear_crop(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("boots.jpg", "boots", 120, 200)]},
            upload_results={
                "results": [
                    result_row("boots.jpg", "boots", {"left": 20, "top": 156, "right": 100, "bottom": 180})
                ]
            },
            findings=findings,
        )

        self.assertFalse(report["passed"])
        self.assertIn("footwear_crop_too_shallow", report["rows"][0]["blocking_reasons"])
        self.assertIn(
            "ask_user_for_full_footwear_reference_preserving_shaft_height",
            report["rows"][0]["recommended_actions"],
        )

    def test_blocks_known_truncated_quality_flag(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("coat.jpg", "outerwear", 120, 180)]},
            upload_results={
                "results": [
                    result_row(
                        "coat.jpg",
                        "outerwear",
                        {"left": 0, "top": 20, "right": 80, "bottom": 176},
                        quality_flags=["source_crop_may_be_truncated"],
                    )
                ]
            },
            findings=findings,
        )

        self.assertFalse(report["passed"])
        self.assertIn("source_crop_truncated", report["rows"][0]["blocking_reasons"])
        self.assertIn("ask_user_for_full_item_photo_or_manual_recrop", report["rows"][0]["recommended_actions"])

    def test_reviews_product_like_crop_touching_multiple_edges_when_area_is_large(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("boots.jpg", "boots", 60, 80)]},
            upload_results={
                "results": [
                    result_row("boots.jpg", "boots", {"left": 0, "top": 0, "right": 60, "bottom": 66})
                ]
            },
            findings=findings,
        )

        self.assertTrue(report["passed"])
        self.assertEqual("review", report["rows"][0]["readiness"])
        self.assertEqual("send_to_provider", report["rows"][0]["provider_dispatch"])
        self.assertIn("crop_touches_source_edge", report["rows"][0]["review_flags"])

    def test_marks_unknown_review_flag_for_manual_review_before_provider(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("top.jpg", "top", 120, 160)]},
            upload_results={
                "results": [
                    result_row(
                        "top.jpg",
                        "top",
                        {"left": 18, "top": 18, "right": 100, "bottom": 140},
                        quality_flags=["manual_alignment_uncertain"],
                    )
                ]
            },
            findings=findings,
        )

        self.assertTrue(report["passed"])
        self.assertIn("unknown_quality_flag:manual_alignment_uncertain", report["rows"][0]["review_flags"])
        self.assertEqual("manual_review_required", report["rows"][0]["provider_dispatch"])
        self.assertEqual(1, report["summary"]["provider_dispatch"]["manual_review_required"])

    def test_known_large_crop_flag_stays_provider_dispatchable(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("top.jpg", "top", 120, 160)]},
            upload_results={
                "results": [
                    result_row(
                        "top.jpg",
                        "top",
                        {"left": 0, "top": 0, "right": 120, "bottom": 150},
                        quality_flags=["crop_covers_most_of_image"],
                    )
                ]
            },
            findings=findings,
        )

        self.assertTrue(report["passed"])
        self.assertEqual("review", report["rows"][0]["readiness"])
        self.assertIn("crop_covers_most_of_image", report["rows"][0]["review_flags"])
        self.assertEqual("send_to_provider", report["rows"][0]["provider_dispatch"])

    def test_blocks_small_crop_touching_multiple_edges(self) -> None:
        findings: list[dict] = []

        report = assess_actual_photo_crop_readiness(
            manifest={"items": [manifest_item("bag.jpg", "bag", 120, 160)]},
            upload_results={
                "results": [
                    result_row("bag.jpg", "bag", {"left": 0, "top": 0, "right": 120, "bottom": 50})
                ]
            },
            findings=findings,
        )

        self.assertFalse(report["passed"])
        self.assertIn("crop_touches_multiple_source_edges", report["rows"][0]["blocking_reasons"])


def manifest_item(filename: str, category: str, width: int, height: int) -> dict:
    return {
        "filename": filename,
        "expected_category": category,
        "image_width": width,
        "image_height": height,
    }


def result_row(
    filename: str,
    category: str,
    crop_bounds: dict | None,
    quality_flags: list[str] | None = None,
) -> dict:
    return {
        "filename": filename,
        "expected_category": category,
        "category": category,
        "success": True,
        "crop_bounds": crop_bounds,
        "quality_flags": quality_flags or [],
    }


if __name__ == "__main__":
    unittest.main()
