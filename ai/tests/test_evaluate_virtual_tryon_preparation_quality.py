from __future__ import annotations

import unittest

from ai.pipelines.evaluate_virtual_tryon_preparation_quality import evaluate_cases


class VirtualTryOnPreparationQualityEvaluatorTest(unittest.TestCase):
    def test_default_cases_include_ready_and_blocked_inputs(self) -> None:
        report = evaluate_cases()

        self.assertTrue(report["passed"])
        self.assertGreaterEqual(report["summary"]["ready_cases"], 1)
        self.assertGreaterEqual(report["summary"]["blocked_cases"], 1)
        flags = {flag for row in report["results"] for flag in row["quality_flags"]}
        self.assertIn("boot_reference_too_small_for_shaft_preservation", flags)
        self.assertIn("source_crop_may_be_truncated", flags)
        self.assertIn("requires_product_or_generative_reference", flags)
        blocked_rows = [row for row in report["results"] if not row["tryon_ready"]]
        self.assertTrue(all(row["blocking_reasons"] for row in blocked_rows))
        self.assertTrue(all(row["recommended_actions"] for row in blocked_rows))
        self.assertIn(
            "ask_user_for_full_footwear_reference_preserving_shaft_height",
            {action for row in blocked_rows for action in row["recommended_actions"]},
        )


if __name__ == "__main__":
    unittest.main()
