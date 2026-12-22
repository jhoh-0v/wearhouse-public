from __future__ import annotations

import unittest

from ai.pipelines.summarize_ai_quality_readiness import CANONICAL_CATEGORIES, summarize_readiness


class AiQualityReadinessSummaryTest(unittest.TestCase):
    def test_passes_when_all_capability_reports_meet_thresholds(self) -> None:
        report = summarize_readiness(
            person_worn_report=person_worn_report(),
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon_report(),
            local_closet_smoke_report=local_closet_report(),
        )

        self.assertTrue(report["passed"])
        self.assertEqual([], report["findings"])
        self.assertTrue(report["capabilities"]["person_worn_recognition"]["passed"])
        self.assertTrue(report["capabilities"]["recommendation"]["passed"])
        self.assertTrue(report["capabilities"]["virtual_tryon_preparation"]["passed"])
        self.assertTrue(report["capabilities"]["local_closet_smoke"]["passed"])
        self.assertIn(
            "ask_user_for_full_item_photo_or_manual_recrop",
            report["capabilities"]["virtual_tryon_preparation"]["recommended_actions"],
        )

    def test_includes_actual_photo_smoke_when_report_is_provided(self) -> None:
        report = summarize_readiness(
            person_worn_report=person_worn_report(),
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon_report(),
            local_closet_smoke_report=local_closet_report(),
            actual_photo_smoke_report=actual_photo_report(),
        )

        self.assertTrue(report["passed"])
        self.assertTrue(report["capabilities"]["actual_photo_smoke"]["passed"])
        self.assertEqual(6, report["capabilities"]["actual_photo_smoke"]["recommendation_robustness_cases"])
        self.assertEqual(0, report["capabilities"]["actual_photo_smoke"]["recommendation_robustness_benign_failures"])
        self.assertEqual(0, report["capabilities"]["actual_photo_smoke"]["recommendation_robustness_damaging_not_detected"])
        self.assertEqual(38, report["capabilities"]["actual_photo_smoke"]["color_evaluated"])
        self.assertEqual(1, report["capabilities"]["actual_photo_smoke"]["color_skipped"])
        self.assertEqual(1, report["capabilities"]["actual_photo_smoke"]["color_weak_label_count"])
        self.assertEqual(
            "weak-blue-label.jpg",
            report["capabilities"]["actual_photo_smoke"]["color_weak_label_rows"][0]["filename"],
        )
        self.assertEqual(40, report["capabilities"]["actual_photo_smoke"]["crop_readiness_rows"])
        self.assertEqual(0, report["capabilities"]["actual_photo_smoke"]["crop_readiness_blocked"])
        self.assertEqual(39, report["capabilities"]["actual_photo_smoke"]["crop_provider_send_to_provider"])
        self.assertEqual(1, report["capabilities"]["actual_photo_smoke"]["crop_provider_manual_review_required"])
        self.assertTrue(report["capabilities"]["actual_photo_smoke"]["virtual_tryon_visual_quality_passed"])
        self.assertEqual(47.66, report["capabilities"]["actual_photo_smoke"]["virtual_tryon_channel_stddev"])
        self.assertEqual(1000, report["capabilities"]["actual_photo_smoke"]["virtual_tryon_unique_color_count_64px"])
        self.assertEqual(["run_fresh_current_provider_smoke_before_release_claim"], report["next_actions"])

    def test_fails_when_boots_are_undercovered(self) -> None:
        person = person_worn_report()
        person["by_category"]["boots"]["total"] = 46

        report = summarize_readiness(
            person_worn_report=person,
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon_report(),
            local_closet_smoke_report=local_closet_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("person_worn_category_undercovered", {finding["code"] for finding in report["findings"]})

    def test_fails_when_virtual_tryon_report_has_no_blocked_ambiguous_case(self) -> None:
        tryon = tryon_report()
        for row in tryon["results"]:
            row["tryon_ready"] = True
            row["quality_flags"] = []

        report = summarize_readiness(
            person_worn_report=person_worn_report(),
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon,
            local_closet_smoke_report=local_closet_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("virtual_tryon_preparation_no_blocked_case", {finding["code"] for finding in report["findings"]})

    def test_fails_when_blocked_virtual_tryon_case_has_no_recommended_action(self) -> None:
        tryon = tryon_report()
        tryon["results"][1]["recommended_actions"] = []

        report = summarize_readiness(
            person_worn_report=person_worn_report(),
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon,
            local_closet_smoke_report=local_closet_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("virtual_tryon_preparation_missing_actions", {finding["code"] for finding in report["findings"]})

    def test_fails_when_local_closet_smoke_has_missing_coverage(self) -> None:
        local = local_closet_report()
        local["recommendation"]["results"] = [
            row for row in local["recommendation"]["results"] if "exercise" not in row["case_name"]
        ]

        report = summarize_readiness(
            person_worn_report=person_worn_report(),
            recommendation_scorecard_report=scorecard_report(),
            recommendation_robustness_report=robustness_report(),
            virtual_tryon_preparation_report=tryon_report(),
            local_closet_smoke_report=local,
        )

        self.assertFalse(report["passed"])
        self.assertIn("local_closet_smoke_missing_coverage", {finding["code"] for finding in report["findings"]})


def person_worn_report() -> dict:
    return {
        "passed": True,
        "recall": 0.94,
        "region_recall": 0.98,
        "total": 416,
        "by_category": {
            category: {"total": 50, "recall": 0.90, "region_recall": 0.98}
            for category in CANONICAL_CATEGORIES
        },
    }


def scorecard_report() -> dict:
    names = [
        "rainy cold minimal work",
        "korean interview business clear",
        "snowy cold minimal work",
        "hot casual day",
        "exercise summer",
        "date spring",
        "travel cloudy mild",
        "excluded item respected",
    ]
    return {"results": [{"case_name": name, "passed": True, "quality_score": 7.0} for name in names]}


def robustness_report() -> dict:
    return {"summary": {"cases": 8, "failed_mutations": 8, "average_quality_delta": -0.75}}


def tryon_report() -> dict:
    return {
        "passed": True,
        "results": [
            {"case_name": "clean", "passed": True, "tryon_ready": True, "quality_flags": []},
            {
                "case_name": "blocked boot",
                "passed": True,
                "tryon_ready": False,
                "quality_flags": [
                    "boot_reference_too_small_for_shaft_preservation",
                    "requires_product_or_generative_reference",
                ],
                "recommended_actions": [
                    "ask_user_for_full_footwear_reference_preserving_shaft_height",
                    "use_product_photo_or_generative_garment_completion",
                ],
            },
            {
                "case_name": "truncated",
                "passed": True,
                "tryon_ready": False,
                "quality_flags": ["source_crop_may_be_truncated"],
                "recommended_actions": ["ask_user_for_full_item_photo_or_manual_recrop"],
            },
        ],
    }


def local_closet_report() -> dict:
    return {
        "passed": True,
        "closet_summary": {
            "items": 13,
            "categories": {category: 1 for category in CANONICAL_CATEGORIES},
        },
        "recommendation": {
            "passed": True,
            "results": [
                {"case_name": "closet smoke interview business clear", "passed": True},
                {"case_name": "closet smoke snowy cold business", "passed": True},
                {"case_name": "closet smoke hot exercise sporty", "passed": True},
                {"case_name": "closet smoke date spring classic", "passed": True},
                {"case_name": "closet smoke travel casual cloudy", "passed": True},
                {"case_name": "closet smoke excluded shoes respected", "passed": True},
            ],
        },
        "virtual_tryon_preparation": tryon_report(),
    }


def actual_photo_report() -> dict:
    return {
        "passed": True,
        "recognition_upload": {
            "passed": True,
            "accuracy": 0.95,
            "total": 40,
            "errors": [{"filename": "one.jpg"}, {"filename": "two.jpg"}],
            "color_evaluation": {
                "passed": True,
                "accuracy": 1.0,
                "evaluated": 38,
                "skipped": 1,
                "weak_label_count": 1,
                "errors": [],
                "weak_label_rows": [
                    {
                        "filename": "weak-blue-label.jpg",
                        "expected": "outerwear",
                        "predicted": "outerwear",
                        "color": "silver",
                        "expected_colors": ["blue", "light_blue", "navy"],
                        "visual_support": {
                            "status": "weak",
                            "support_ratios": {"blue": 0.0, "light_blue": 0.0, "navy": 0.0},
                        },
                    }
                ],
            },
        },
        "recommendation": {
            "passed": True,
            "summary": {"cases": 6, "failed_cases": []},
        },
        "crop_readiness": {
            "passed": True,
            "summary": {
                "rows": 40,
                "ready": 31,
                "review": 9,
                "blocked": 0,
                "provider_dispatch": {
                    "send_to_provider": 39,
                    "manual_review_required": 1,
                    "blocked": 0,
                },
            },
        },
        "recommendation_metadata_robustness": {
            "passed": True,
            "summary": {
                "cases": 6,
                "benign_failures": [],
                "damaging_not_detected": [],
                "average_quality_delta": -1.2,
            },
        },
        "virtual_tryon_artifact": {
            "passed": True,
            "provided": True,
            "size_bytes": 88407,
            "visual_quality_passed": True,
            "channel_stddev": 47.66,
            "unique_color_count_64px": 1000,
        },
    }


if __name__ == "__main__":
    unittest.main()
