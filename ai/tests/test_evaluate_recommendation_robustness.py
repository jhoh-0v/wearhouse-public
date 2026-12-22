import unittest
from pathlib import Path

from ai.pipelines.evaluate_recommendation_robustness import evaluate_robustness, mutate_case
from ai.pipelines.evaluate_recommendation_scenarios import evaluate_case, load_cases


FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "recommendation_scorecard_cases.json"


class RecommendationRobustnessTest(unittest.TestCase):
    def test_style_tag_drop_uses_title_signals_when_available(self):
        case = load_cases(FIXTURE_PATH)[0]
        baseline = evaluate_case(case)
        mutated = evaluate_case(mutate_case(case, "drop_style_tags"))

        self.assertTrue(mutated.passed)
        self.assertGreaterEqual(mutated.quality_score, baseline.minimum_quality_score)
        self.assertNotIn("preferred_style_missing", {finding.code for finding in mutated.findings})

    def test_core_category_error_breaks_skeleton(self):
        case = load_cases(FIXTURE_PATH)[0]
        mutated = evaluate_case(mutate_case(case, "core_category_to_accessory"))

        self.assertFalse(mutated.passed)
        self.assertIn("invalid_outfit_skeleton", {finding.code for finding in mutated.findings})

    def test_context_incompatible_cues_break_formal_context(self):
        case = next(case for case in load_cases(FIXTURE_PATH) if "interview" in case.name)
        mutated = evaluate_case(mutate_case(case, "context_incompatible_style_cues"))

        self.assertFalse(mutated.passed)
        self.assertIn("formal_context_casual_item", {finding.code for finding in mutated.findings})

    def test_context_incompatible_cues_break_exercise_context(self):
        case = next(case for case in load_cases(FIXTURE_PATH) if "exercise" in case.name)
        mutated = evaluate_case(mutate_case(case, "context_incompatible_style_cues"))

        self.assertFalse(mutated.passed)
        self.assertIn("occasion_style_conflict", {finding.code for finding in mutated.findings})

    def test_robustness_report_summarizes_mutations(self):
        cases = load_cases(FIXTURE_PATH)[:2]

        report = evaluate_robustness(cases, ("drop_style_tags", "accent_color_noise"))

        self.assertEqual(report["summary"]["cases"], 2)
        self.assertEqual(report["summary"]["mutations_per_case"], 2)
        self.assertLess(report["summary"]["average_quality_delta"], 0)


if __name__ == "__main__":
    unittest.main()

