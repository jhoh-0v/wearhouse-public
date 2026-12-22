import unittest

from ai.pipelines.evaluate_recommendation_scenarios import (
    ClothingItem,
    RecommendationCase,
    RecommendationContext,
    evaluate_case,
)


USER_ID = "user-1"


def fixture_closet():
    return (
        ClothingItem("minimal-top", USER_ID, "top", "white", "all_season", ("minimal", "classic")),
        ClothingItem("business-bottom", USER_ID, "bottom", "navy", "all_season", ("business", "minimal")),
        ClothingItem("classic-shoes", USER_ID, "shoes", "black", "all_season", ("classic",)),
        ClothingItem("rain-outer", USER_ID, "outerwear", "beige", "winter", ("outdoor", "casual")),
        ClothingItem("sport-top", USER_ID, "top", "blue", "summer", ("sporty",)),
        ClothingItem("sport-bottom", USER_ID, "bottom", "gray", "summer", ("sporty",)),
        ClothingItem("date-dress", USER_ID, "dress", "black", "spring", ("date", "classic")),
        ClothingItem("street-top", USER_ID, "top", "orange", "summer", ("street",)),
        ClothingItem("other-user-bottom", "user-2", "bottom", "black", "all_season", ("minimal",)),
    )


class RecommendationScenarioEvaluatorTest(unittest.TestCase):
    def test_passes_context_fit_work_recommendation(self):
        case = RecommendationCase(
            name="rainy minimal work outfit",
            user_id=USER_ID,
            context=RecommendationContext("work", "rain", 8.0, "minimal"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom", "classic-shoes", "rain-outer"),
            minimum_quality_score=6.0,
        )

        result = evaluate_case(case)

        self.assertTrue(result.passed)
        self.assertGreaterEqual(result.quality_score, 6.0)

    def test_rejects_fictional_recommended_item_id(self):
        case = RecommendationCase(
            name="fictional item",
            user_id=USER_ID,
            context=RecommendationContext("casual", "clear", 20.0),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "missing-bottom"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("unknown_recommended_item", {finding.code for finding in result.findings})

    def test_rejects_support_only_outfit(self):
        case = RecommendationCase(
            name="support only",
            user_id=USER_ID,
            context=RecommendationContext("casual", "clear", 20.0),
            closet=fixture_closet(),
            recommended_item_ids=("classic-shoes", "rain-outer"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("invalid_outfit_skeleton", {finding.code for finding in result.findings})

    def test_rejects_duplicate_core_category(self):
        case = RecommendationCase(
            name="two tops",
            user_id=USER_ID,
            context=RecommendationContext("casual", "clear", 20.0),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "street-top", "business-bottom"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("invalid_outfit_skeleton", {finding.code for finding in result.findings})

    def test_rejects_excluded_item_in_result(self):
        case = RecommendationCase(
            name="excluded leakage",
            user_id=USER_ID,
            context=RecommendationContext("work", "clear", 18.0),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom"),
            excluded_item_ids=("business-bottom",),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("excluded_item_recommended", {finding.code for finding in result.findings})

    def test_rejects_other_user_item(self):
        case = RecommendationCase(
            name="other user item",
            user_id=USER_ID,
            context=RecommendationContext("work", "clear", 18.0),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "other-user-bottom"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("recommended_item_owner", {finding.code for finding in result.findings})

    def test_scores_style_prior_difference_without_api_call(self):
        minimal_case = RecommendationCase(
            name="minimal prior",
            user_id=USER_ID,
            context=RecommendationContext("work", "clear", 18.0, "minimal"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom", "classic-shoes"),
        )
        sporty_case = RecommendationCase(
            name="sport prior mismatch",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 28.0, "sporty"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom", "classic-shoes"),
        )

        minimal_result = evaluate_case(minimal_case)
        sporty_result = evaluate_case(sporty_case)

        self.assertGreater(minimal_result.quality_score, sporty_result.quality_score)
        self.assertIn("preferred_style_missing", {finding.code for finding in sporty_result.findings})

    def test_rejects_short_sleeve_shorts_for_interview_business_context(self):
        case = RecommendationCase(
            name="interview bad casual outfit",
            user_id=USER_ID,
            context=RecommendationContext("면접", "clear", 22.0, "business"),
            closet=(
                *fixture_closet(),
                ClothingItem(
                    "short-sleeve-tee",
                    USER_ID,
                    "top",
                    "white",
                    "summer",
                    ("casual",),
                    "White short sleeve t-shirt",
                ),
                ClothingItem(
                    "khaki-shorts",
                    USER_ID,
                    "bottom",
                    "khaki",
                    "summer",
                    ("casual",),
                    "Khaki shorts",
                ),
            ),
            recommended_item_ids=("short-sleeve-tee", "khaki-shorts"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("formal_context_casual_item", {finding.code for finding in result.findings})

    def test_title_signals_recover_formal_dress_without_style_tags(self):
        case = RecommendationCase(
            name="interview dress title fallback",
            user_id=USER_ID,
            context=RecommendationContext("interview", "clear", 22.0, "business"),
            closet=(
                ClothingItem(
                    "blue-dress",
                    USER_ID,
                    "dress",
                    "navy",
                    "all_season",
                    (),
                    "Arrow Woman Blue Dress",
                ),
                ClothingItem(
                    "formal-shoes",
                    USER_ID,
                    "shoes",
                    "black",
                    "all_season",
                    (),
                    "Black formal shoes",
                ),
            ),
            recommended_item_ids=("blue-dress", "formal-shoes"),
            minimum_quality_score=6.0,
        )

        result = evaluate_case(case)

        self.assertTrue(result.passed)
        self.assertNotIn("preferred_style_missing", {finding.code for finding in result.findings})

    def test_title_signals_recover_exercise_track_pants_without_style_tags(self):
        case = RecommendationCase(
            name="exercise track pants title fallback",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 28.0, "sporty"),
            closet=(
                ClothingItem("puma-shirt", USER_ID, "top", "gray", "summer", (), "Puma Men Grey T-shirt"),
                ClothingItem(
                    "track-pants",
                    USER_ID,
                    "bottom",
                    "black",
                    "all_season",
                    (),
                    "Manchester United Men Solid Black Track Pants",
                ),
            ),
            recommended_item_ids=("puma-shirt", "track-pants"),
            minimum_quality_score=6.0,
        )

        result = evaluate_case(case)

        self.assertTrue(result.passed)
        self.assertNotIn("occasion_style_conflict", {finding.code for finding in result.findings})

    def test_rejects_track_pants_for_interview_without_style_tags(self):
        case = RecommendationCase(
            name="interview track pants bad fallback",
            user_id=USER_ID,
            context=RecommendationContext("interview", "clear", 22.0, "business"),
            closet=(
                ClothingItem("dress-shirt", USER_ID, "top", "white", "all_season", (), "White dress shirt"),
                ClothingItem(
                    "track-pants",
                    USER_ID,
                    "bottom",
                    "black",
                    "all_season",
                    (),
                    "Manchester United Men Solid Black Track Pants",
                ),
            ),
            recommended_item_ids=("dress-shirt", "track-pants"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("formal_context_casual_item", {finding.code for finding in result.findings})

    def test_rejects_cold_snow_recommendation_without_available_outerwear(self):
        case = RecommendationCase(
            name="snow missing coat",
            user_id=USER_ID,
            context=RecommendationContext("work", "눈", 2.0, "minimal"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom", "classic-shoes"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("missing_required_outerwear", {finding.code for finding in result.findings})

    def test_rejects_formal_outfit_for_exercise_context(self):
        case = RecommendationCase(
            name="exercise formal mismatch",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 24.0, "sporty"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("occasion_style_conflict", {finding.code for finding in result.findings})

    def test_rejects_sport_outfit_for_date_context(self):
        case = RecommendationCase(
            name="date sporty mismatch",
            user_id=USER_ID,
            context=RecommendationContext("date", "clear", 22.0, "date"),
            closet=fixture_closet(),
            recommended_item_ids=("sport-top", "sport-bottom"),
        )

        result = evaluate_case(case)

        self.assertFalse(result.passed)
        self.assertIn("occasion_style_conflict", {finding.code for finding in result.findings})

    def test_allows_business_preferred_style_for_travel_context(self):
        case = RecommendationCase(
            name="business trip",
            user_id=USER_ID,
            context=RecommendationContext("travel", "clear", 18.0, "business"),
            closet=fixture_closet(),
            recommended_item_ids=("minimal-top", "business-bottom"),
        )

        result = evaluate_case(case)

        self.assertTrue(result.passed)
        self.assertNotIn("occasion_style_conflict", {finding.code for finding in result.findings})


if __name__ == "__main__":
    unittest.main()

