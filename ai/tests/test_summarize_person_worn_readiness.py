from __future__ import annotations

import unittest

from ai.pipelines.summarize_person_worn_readiness import summarize_reports


def category_row(matched: int, total: int) -> dict[str, int | float]:
    return {
        "matched": matched,
        "region_matched": total,
        "total": total,
        "recall": round(matched / total, 4) if total else 0.0,
        "region_recall": 1.0 if total else 0.0,
    }


def diagnostics() -> dict[str, object]:
    return {
        "category_confusion_pairs": [],
        "failure_pairs": [],
        "refinement_summary": {
            "changed_category": 0,
            "enabled_matches": 0,
            "rows_with_raw_category": 0,
            "rows_with_refinement": 0,
        },
    }


class PersonWornReadinessSummaryTest(unittest.TestCase):
    def test_combines_supplemental_source_reports_by_category(self) -> None:
        fashionpedia = {
            "matched": 70,
            "region_matched": 70,
            "total": 70,
            "recall": 1.0,
            "region_recall": 1.0,
            "by_category": {
                "top": category_row(10, 10),
                "bottom": category_row(10, 10),
                "outerwear": category_row(10, 10),
                "dress": category_row(10, 10),
                "shoes": category_row(10, 10),
                "bag": category_row(10, 10),
                "accessory": category_row(10, 10),
            },
            **diagnostics(),
        }
        open_images = {
            "matched": 10,
            "region_matched": 10,
            "total": 10,
            "recall": 1.0,
            "region_recall": 1.0,
            "by_category": {
                "boots": category_row(10, 10),
            },
            **diagnostics(),
        }

        report = summarize_reports(
            [("fashionpedia", fashionpedia), ("open_images_boots", open_images)],
            min_samples_per_category=10,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(80, report["total"])
        self.assertEqual(10, report["by_category"]["boots"]["total"])
        self.assertEqual({"open_images_boots": 10, "fashionpedia": 0}, report["by_category"]["boots"]["source_totals"])

    def test_blocks_undercovered_category_even_when_recall_is_high(self) -> None:
        report = summarize_reports(
            [
                (
                    "open_images_boots",
                    {
                        "matched": 46,
                        "region_matched": 46,
                        "total": 46,
                        "recall": 1.0,
                        "region_recall": 1.0,
                        "by_category": {"boots": category_row(46, 46)},
                        **diagnostics(),
                    },
                )
            ],
            min_samples_per_category=50,
        )

        self.assertFalse(report["passed"])
        self.assertIn("collect_or_export_more_heldout_samples_for_undercovered_categories", report["next_actions"])
        self.assertEqual("combined_category_samples_below_threshold", report["findings"][0]["code"])

    def test_blocks_category_recall_below_threshold(self) -> None:
        report = summarize_reports(
            [
                (
                    "fashionpedia",
                    {
                        "matched": 84,
                        "region_matched": 100,
                        "total": 100,
                        "recall": 0.84,
                        "region_recall": 1.0,
                        "by_category": {"top": category_row(84, 100)},
                        **diagnostics(),
                    },
                )
            ],
            min_recall=0.0,
            min_category_recall=0.85,
            min_samples_per_category=50,
        )

        self.assertFalse(report["passed"])
        self.assertTrue(any(finding["code"] == "combined_category_recall_below_threshold" for finding in report["findings"]))

    def test_blocks_source_reports_missing_diagnostic_fields(self) -> None:
        report = summarize_reports(
            [
                (
                    "stale_fashionpedia",
                    {
                        "matched": 100,
                        "region_matched": 100,
                        "total": 100,
                        "recall": 1.0,
                        "region_recall": 1.0,
                        "by_category": {"top": category_row(100, 100)},
                    },
                )
            ],
            min_recall=0.0,
            min_category_recall=0.0,
            min_samples_per_category=0,
        )

        self.assertFalse(report["passed"])
        self.assertEqual(
            [{"label": "stale_fashionpedia", "missing_fields": ["category_confusion_pairs", "failure_pairs", "refinement_summary"]}],
            report["diagnostic_gaps"],
        )
        self.assertTrue(any(
            finding["code"] == "source_report_missing_person_worn_diagnostics"
            for finding in report["findings"]
        ))
        self.assertIn("regenerate_person_worn_detection_reports_with_diagnostics", report["next_actions"])

    def test_aggregates_confusion_pairs_and_refinement_summary(self) -> None:
        report = summarize_reports(
            [
                (
                    "fashionpedia",
                    {
                        "matched": 8,
                        "region_matched": 10,
                        "total": 10,
                        "recall": 0.8,
                        "region_recall": 1.0,
                        "by_category": {"top": category_row(8, 10)},
                        "category_confusion_pairs": [
                            {"expected": "top", "predicted": "outerwear", "count": 1, "ratio": 0.1}
                        ],
                        "failure_pairs": [
                            {
                                "expected": "top",
                                "predicted": "outerwear",
                                "reason": "no_compatible_category_detection",
                                "count": 1,
                                "ratio": 0.1,
                            }
                        ],
                        "refinement_summary": {
                            "rows_with_raw_category": 10,
                            "rows_with_refinement": 3,
                            "changed_category": 2,
                            "enabled_matches": 1,
                        },
                    },
                ),
                (
                    "open_images_boots",
                    {
                        "matched": 9,
                        "region_matched": 10,
                        "total": 10,
                        "recall": 0.9,
                        "region_recall": 1.0,
                        "by_category": {"boots": category_row(9, 10)},
                        "category_confusion_pairs": [
                            {"expected": "boots", "predicted": "shoes", "count": 1, "ratio": 0.1}
                        ],
                        "failure_pairs": [
                            {
                                "expected": "boots",
                                "predicted": "shoes",
                                "reason": "no_compatible_category_detection",
                                "count": 1,
                                "ratio": 0.1,
                            }
                        ],
                        "refinement_summary": {
                            "rows_with_raw_category": 10,
                            "rows_with_refinement": 2,
                            "changed_category": 1,
                            "enabled_matches": 1,
                        },
                    },
                ),
            ],
            min_recall=0.0,
            min_category_recall=0.0,
            min_samples_per_category=0,
        )

        self.assertEqual(
            [
                {"count": 1, "expected": "boots", "predicted": "shoes", "ratio": 0.05},
                {"count": 1, "expected": "top", "predicted": "outerwear", "ratio": 0.05},
            ],
            report["category_confusion_pairs"],
        )
        self.assertEqual(2, len(report["failure_pairs"]))
        self.assertEqual(
            {
                "changed_category": 3,
                "enabled_matches": 2,
                "rows_with_raw_category": 20,
                "rows_with_refinement": 5,
            },
            report["refinement_summary"],
        )

    def test_blocks_combined_dominant_confusion_pair(self) -> None:
        report = summarize_reports(
            [
                (
                    "fashionpedia",
                    {
                        "matched": 80,
                        "region_matched": 100,
                        "total": 100,
                        "recall": 0.8,
                        "region_recall": 1.0,
                        "by_category": {"top": category_row(80, 100)},
                        "category_confusion_pairs": [
                            {"expected": "top", "predicted": "outerwear", "count": 11, "ratio": 0.11}
                        ],
                    },
                )
            ],
            min_recall=0.0,
            min_category_recall=0.0,
            min_samples_per_category=0,
        )

        self.assertFalse(report["passed"])
        self.assertTrue(any(
            finding["code"] == "combined_dominant_category_confusion_pair_above_threshold"
            for finding in report["findings"]
        ))
        self.assertIn("inspect_dominant_person_worn_confusion_pairs", report["next_actions"])


if __name__ == "__main__":
    unittest.main()
