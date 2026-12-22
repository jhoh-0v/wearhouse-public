from __future__ import annotations

import unittest

from ai.pipelines.evaluate_local_closet_ai_smoke import evaluate_local_closet_smoke
from ai.pipelines.evaluate_recommendation_scenarios import (
    ClothingItem,
    RecommendationCase,
    RecommendationContext,
)


USER_ID = "11111111-1111-4111-8111-111111111111"


class LocalClosetAiSmokeEvaluatorTest(unittest.TestCase):
    def test_default_local_closet_smoke_passes_without_paid_providers(self) -> None:
        report = evaluate_local_closet_smoke()

        self.assertTrue(report["passed"])
        self.assertTrue(report["recommendation"]["passed"])
        self.assertGreaterEqual(report["recommendation"]["summary"]["cases"], 6)
        self.assertEqual([], report["recommendation"]["summary"]["failed_cases"])
        self.assertTrue(report["virtual_tryon_preparation"]["passed"])
        self.assertGreaterEqual(report["virtual_tryon_preparation"]["summary"]["ready_cases"], 1)
        self.assertGreaterEqual(report["virtual_tryon_preparation"]["summary"]["blocked_cases"], 1)
        self.assertEqual(1, report["closet_summary"]["categories"]["boots"])

    def test_fails_when_a_recommendation_uses_an_excluded_item(self) -> None:
        closet = (
            ClothingItem(
                "aaaaaaaa-0000-4000-8000-000000000001",
                USER_ID,
                "top",
                "white",
                "all_season",
                ("minimal",),
                "White basic tee",
            ),
            ClothingItem(
                "aaaaaaaa-0000-4000-8000-000000000002",
                USER_ID,
                "bottom",
                "navy",
                "all_season",
                ("minimal",),
                "Navy trousers",
            ),
        )
        case = RecommendationCase(
            name="excluded leak",
            user_id=USER_ID,
            context=RecommendationContext("casual", "clear", 20.0, "minimal"),
            closet=closet,
            recommended_item_ids=(
                "aaaaaaaa-0000-4000-8000-000000000001",
                "aaaaaaaa-0000-4000-8000-000000000002",
            ),
            excluded_item_ids=("aaaaaaaa-0000-4000-8000-000000000002",),
        )

        report = evaluate_local_closet_smoke(recommendation_cases=(case,))

        self.assertFalse(report["passed"])
        self.assertFalse(report["recommendation"]["passed"])
        self.assertEqual(["excluded leak"], report["recommendation"]["summary"]["failed_cases"])


if __name__ == "__main__":
    unittest.main()
