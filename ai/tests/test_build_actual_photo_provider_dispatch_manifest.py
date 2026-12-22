from __future__ import annotations

import unittest

from ai.pipelines.build_actual_photo_provider_dispatch_manifest import build_provider_dispatch_manifest


class ActualPhotoProviderDispatchManifestTest(unittest.TestCase):
    def test_splits_provider_ready_manual_review_and_blocked_rows(self) -> None:
        report = build_provider_dispatch_manifest(
            actual_photo_smoke_report={
                "crop_readiness": {
                    "rows": [
                        crop_row("top.jpg", "top", "send_to_provider"),
                        crop_row("coat.jpg", "outerwear", "manual_review_required"),
                        crop_row("boots.jpg", "boots", "blocked", blocking_reasons=["footwear_crop_too_shallow"]),
                    ]
                }
            },
            source_manifest={
                "items": [
                    {"file": "fixtures/top.jpg", "expected_category": "top"},
                    {"file": "fixtures/coat.jpg", "expected_category": "outerwear"},
                    {"file": "fixtures/boots.jpg", "expected_category": "boots"},
                ]
            },
        )

        self.assertFalse(report["passed"])
        self.assertEqual(3, report["summary"]["rows"])
        self.assertEqual(1, report["summary"]["send_to_provider"])
        self.assertEqual(1, report["summary"]["manual_review_required"])
        self.assertEqual(1, report["summary"]["blocked"])
        self.assertEqual("fixtures/top.jpg", report["provider_ready"][0]["source_file"])
        self.assertEqual("coat.jpg", report["manual_review_required"][0]["filename"])
        self.assertEqual("footwear_crop_too_shallow", report["blocked"][0]["blocking_reasons"][0])
        self.assertIn("actual_photo_provider_dispatch_blocked_rows", {finding["code"] for finding in report["findings"]})

    def test_unknown_dispatch_is_routed_to_manual_review(self) -> None:
        report = build_provider_dispatch_manifest(
            actual_photo_smoke_report={
                "crop_readiness": {
                    "rows": [
                        crop_row("top.jpg", "top", ""),
                    ]
                }
            },
        )

        self.assertTrue(report["passed"])
        self.assertEqual(0, report["summary"]["send_to_provider"])
        self.assertEqual(1, report["summary"]["manual_review_required"])
        self.assertEqual("manual_review_required", report["manual_review_required"][0]["provider_dispatch"])


def crop_row(
    filename: str,
    category: str,
    provider_dispatch: str,
    blocking_reasons: list[str] | None = None,
) -> dict:
    return {
        "filename": filename,
        "category": category,
        "expected_category": category,
        "provider_dispatch": provider_dispatch,
        "readiness": "blocked" if provider_dispatch == "blocked" else "review",
        "blocking_reasons": blocking_reasons or [],
        "review_flags": [],
        "recommended_actions": ["send_to_provider"],
        "crop_area_ratio": 0.4,
        "crop_height_ratio": 0.5,
        "edge_touch_count": 0,
    }


if __name__ == "__main__":
    unittest.main()
