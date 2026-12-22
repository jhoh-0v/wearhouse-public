import unittest
from pathlib import Path

from ai.pipelines.estimate_ai_costs import OperationCostInput, estimate_costs, load_operations


FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "ai_cost_profile.example.json"


class AiCostEstimatorTest(unittest.TestCase):
    def test_estimates_single_operation_cost_with_retry_rate(self):
        report = estimate_costs([
            OperationCostInput(
                name="recommendation",
                active_users=10,
                days=30,
                calls_per_user_per_day=2,
                input_tokens_per_call=1000,
                output_tokens_per_call=500,
                input_usd_per_million_tokens=1.0,
                output_usd_per_million_tokens=2.0,
                retry_rate=0.1,
            )
        ])

        self.assertEqual(report["operations"][0]["billable_calls"], 660.0)
        self.assertAlmostEqual(report["total_cost_usd"], 1.32)

    def test_loads_profile_with_defaults(self):
        operations = load_operations(FIXTURE_PATH)

        self.assertEqual(len(operations), 2)
        self.assertEqual(operations[0].active_users, 50)
        self.assertEqual(operations[1].retry_rate, 0.1)


if __name__ == "__main__":
    unittest.main()

