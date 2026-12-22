from __future__ import annotations

import unittest

from ai.pipelines.audit_detector_training_readiness import audit_readiness


class DetectorTrainingReadinessAuditTest(unittest.TestCase):
    def test_audit_flags_missing_samples_and_candidate_not_improved(self) -> None:
        dataset_report = {
            "counts": {"accessory": 50, "boots": 0},
            "split_counts": {
                "train": {"accessory": 45, "boots": 0},
                "val": {"accessory": 5, "boots": 0},
            },
            "source_label_counts": {"accessory": {"hat": 50}, "boots": {}},
            "bbox_statistics": {
                "accessory": {"count": 50, "median_area_ratio": 0.008, "tiny_bbox_count": 28},
                "boots": {"count": 0, "median_area_ratio": 0.0, "tiny_bbox_count": 0},
            },
        }
        baseline = {
            "recall": 0.8,
            "region_recall": 0.8,
            "by_category": {"accessory": {"total": 5, "recall": 0.0}, "boots": {"total": 0, "recall": 0.0}},
        }
        candidate = {
            "recall": 0.8,
            "region_recall": 0.8,
            "by_category": {"accessory": {"total": 5, "recall": 0.0}, "boots": {"total": 0, "recall": 0.0}},
        }

        report = audit_readiness(
            dataset_report,
            baseline,
            candidate,
            target_categories={"accessory", "boots"},
            min_train_samples=50,
            min_validation_samples=5,
        )

        codes = {finding["code"] for finding in report["findings"]}
        self.assertFalse(report["passed"])
        self.assertIn("insufficient_training_samples", codes)
        self.assertIn("insufficient_validation_samples", codes)
        self.assertIn("small_object_training_category", codes)
        self.assertIn("candidate_category_not_improved", codes)
        self.assertIn("do_not_promote_candidate_detector", report["next_actions"])

    def test_audit_passes_when_data_and_candidate_are_ready(self) -> None:
        dataset_report = {
            "counts": {"accessory": 80},
            "split_counts": {"train": {"accessory": 70}, "val": {"accessory": 10}},
            "source_label_counts": {"accessory": {"hat": 40, "belt": 40}},
            "bbox_statistics": {"accessory": {"count": 80, "median_area_ratio": 0.03, "tiny_bbox_count": 0}},
        }
        baseline = {"recall": 0.8, "region_recall": 0.8, "by_category": {"accessory": {"total": 10, "recall": 0.0}}}
        candidate = {"recall": 0.85, "region_recall": 0.85, "by_category": {"accessory": {"total": 10, "recall": 0.3}}}

        report = audit_readiness(
            dataset_report,
            baseline,
            candidate,
            target_categories={"accessory"},
            min_train_samples=50,
            min_validation_samples=5,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(["candidate_is_ready_for_larger_heldout_evaluation"], report["next_actions"])

    def test_audit_uses_tile_bbox_statistics_when_full_bbox_statistics_are_absent(self) -> None:
        dataset_report = {
            "counts": {"accessory": 60},
            "split_counts": {"train": {"accessory": 55}, "val": {"accessory": 5}},
            "source_label_counts": {"accessory": {"hat": 30, "belt": 30}},
            "original_bbox_statistics": {"accessory": {"count": 60, "median_area_ratio": 0.004, "tiny_bbox_count": 40}},
            "tile_bbox_statistics": {"accessory": {"count": 60, "median_area_ratio": 0.034, "tiny_bbox_count": 5}},
        }
        baseline = {"recall": 0.8, "region_recall": 0.8, "by_category": {"accessory": {"total": 5, "recall": 0.0}}}
        candidate = {"recall": 0.9, "region_recall": 0.9, "by_category": {"accessory": {"total": 5, "recall": 0.6}}}

        report = audit_readiness(
            dataset_report,
            baseline,
            candidate,
            target_categories={"accessory"},
            min_train_samples=50,
            min_validation_samples=5,
        )

        codes = {finding["code"] for finding in report["findings"]}
        self.assertTrue(report["passed"])
        self.assertNotIn("small_object_training_category", codes)
        self.assertEqual(0.034, report["category_rows"]["accessory"]["bbox_statistics"]["median_area_ratio"])
        self.assertEqual(0.004, report["category_rows"]["accessory"]["original_bbox_statistics"]["median_area_ratio"])


if __name__ == "__main__":
    unittest.main()
