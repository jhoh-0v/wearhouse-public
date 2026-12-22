from __future__ import annotations

import unittest

from ai.pipelines.compare_person_worn_detection_reports import compare_reports


class PersonWornDetectionReportComparisonTest(unittest.TestCase):
    def test_compare_reports_passes_when_candidate_improves_recall(self) -> None:
        baseline = {
            "matched": 8,
            "total": 10,
            "recall": 0.8,
            "region_recall": 0.9,
            "by_category": {"top": {"total": 5, "recall": 0.8, "region_recall": 1.0}},
        }
        candidate = {
            "matched": 9,
            "total": 10,
            "recall": 0.9,
            "region_recall": 0.9,
            "by_category": {"top": {"total": 5, "recall": 1.0, "region_recall": 1.0}},
        }

        report = compare_reports(baseline, candidate, min_recall_delta=0.05, require_no_category_regression=True)

        self.assertTrue(report["passed"])
        self.assertEqual(0.1, report["delta"]["recall"])
        self.assertEqual(0.2, report["by_category"]["top"]["recall_delta"])

    def test_compare_reports_blocks_overall_regression(self) -> None:
        report = compare_reports(
            {"matched": 9, "total": 10, "recall": 0.9, "region_recall": 0.9, "by_category": {}},
            {"matched": 7, "total": 10, "recall": 0.7, "region_recall": 0.8, "by_category": {}},
        )

        self.assertFalse(report["passed"])
        self.assertEqual("candidate_detection_recall_regressed", report["findings"][0]["code"])

    def test_compare_reports_can_block_category_regression(self) -> None:
        baseline = {"recall": 0.9, "region_recall": 0.9, "by_category": {"bag": {"total": 5, "recall": 1.0}}}
        candidate = {"recall": 0.9, "region_recall": 0.9, "by_category": {"bag": {"total": 5, "recall": 0.8}}}

        report = compare_reports(baseline, candidate, require_no_category_regression=True)

        self.assertFalse(report["passed"])
        self.assertEqual("candidate_category_recall_regressed", report["findings"][0]["code"])

    def test_compare_reports_can_require_specific_category_improvement(self) -> None:
        baseline = {"recall": 0.8, "region_recall": 0.9, "by_category": {"accessory": {"total": 5, "recall": 0.0}}}
        unchanged = {"recall": 0.8, "region_recall": 0.9, "by_category": {"accessory": {"total": 5, "recall": 0.0}}}
        improved = {"recall": 0.9, "region_recall": 0.9, "by_category": {"accessory": {"total": 5, "recall": 0.2}}}

        unchanged_report = compare_reports(baseline, unchanged, require_category_improvement={"accessory"})
        improved_report = compare_reports(baseline, improved, require_category_improvement={"accessory"})

        self.assertFalse(unchanged_report["passed"])
        self.assertEqual("candidate_category_not_improved", unchanged_report["findings"][0]["code"])
        self.assertTrue(improved_report["passed"])


if __name__ == "__main__":
    unittest.main()
