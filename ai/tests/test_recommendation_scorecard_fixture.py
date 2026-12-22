import unittest
from pathlib import Path

from ai.pipelines.evaluate_recommendation_scenarios import load_cases, evaluate_case


FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "recommendation_scorecard_cases.json"


class RecommendationScorecardFixtureTest(unittest.TestCase):
    def test_scorecard_fixture_cases_pass(self):
        cases = load_cases(FIXTURE_PATH)

        results = [evaluate_case(case) for case in cases]

        self.assertEqual(len(results), 12)
        self.assertTrue(
            all(result.passed for result in results),
            [result for result in results if not result.passed],
        )


if __name__ == "__main__":
    unittest.main()

