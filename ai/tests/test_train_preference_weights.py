import unittest

from ai.pipelines.train_preference_weights import (
    ClothingItem,
    RecommendationContext,
    extract_features,
    load_feedback_examples_from_mapping,
    simulated_user_score,
    train_artifact,
)


class PreferenceWeightTrainingTest(unittest.TestCase):
    def test_extract_features_includes_context_interactions(self):
        item = ClothingItem("top", "black", "all_season", ("minimal", "classic"))
        context = RecommendationContext("work", "rain", 9.0, "minimal")

        features = extract_features(item, context)

        self.assertEqual(features["category:top"], 1.0)
        self.assertEqual(features["color:black"], 1.0)
        self.assertEqual(features["tag:minimal"], 1.0)
        self.assertEqual(features["occasion:work|tag:minimal"], 1.0)
        self.assertEqual(features["preferred_style:minimal|tag:minimal"], 1.0)
        self.assertEqual(features["temp:cold|season:all_season"], 1.0)
        self.assertEqual(features["weather:rain|category:top"], 1.0)

    def test_simulated_user_prefers_contextual_minimal_work_item(self):
        context = RecommendationContext("work", "clear", 17.0, "minimal")
        preferred = ClothingItem("top", "black", "all_season", ("minimal", "business"))
        disliked = ClothingItem("top", "orange", "summer", ("street",))

        self.assertGreater(
            simulated_user_score(preferred, context),
            simulated_user_score(disliked, context),
        )

    def test_training_artifact_contains_expected_weight_directions(self):
        artifact = train_artifact(examples=500, epochs=120, seed=1234)
        weights = artifact["feature_weights"]

        self.assertEqual(artifact["version"], "recommendation_preference_weights_v1")
        self.assertGreater(weights["tag:minimal"], 0.0)
        self.assertGreater(weights["color_group:neutral"], 0.0)
        self.assertLess(weights["color:orange"], 0.0)
        self.assertGreaterEqual(
            artifact["training_summary"]["validation"]["binary_accuracy"],
            0.75,
        )

    def test_training_artifact_can_use_canonical_feedback_export(self):
        payload = {
            "recommendations": [
                {
                    "id": "rec-1",
                    "user_id": "user-1",
                    "context": {
                        "occasion": "work",
                        "weather_condition": "clear",
                        "temperature_celsius": 17.0,
                        "preferred_style": "minimal",
                    },
                    "recommended_item_ids": ["item-1", "item-2"],
                },
                {
                    "id": "rec-2",
                    "user_id": "user-1",
                    "context": {
                        "occasion": "exercise",
                        "weatherCondition": "clear",
                        "temperatureCelsius": 24.0,
                    },
                    "recommended_item_ids": ["item-3"],
                },
            ],
            "recommendation_feedback": [
                {
                    "recommendation_id": "rec-1",
                    "user_id": "user-1",
                    "feedback_type": "like",
                },
                {
                    "recommendation_id": "rec-2",
                    "user_id": "user-1",
                    "feedback_type": "dislike",
                },
            ],
            "clothing_items": [
                {
                    "id": "item-1",
                    "user_id": "user-1",
                    "category": "top",
                    "color": "black",
                    "season": "all_season",
                    "style_tags": ["minimal", "business"],
                },
                {
                    "id": "item-2",
                    "user_id": "user-1",
                    "category": "bottom",
                    "color": "navy",
                    "season": "all_season",
                    "style_tags": ["classic"],
                },
                {
                    "id": "item-3",
                    "user_id": "user-1",
                    "category": "top",
                    "color": "orange",
                    "season": "summer",
                    "style_tags": ["formal"],
                },
            ],
        }

        feedback_examples = load_feedback_examples_from_mapping(payload)
        artifact = train_artifact(
            examples=60,
            epochs=60,
            seed=4321,
            feedback_examples=feedback_examples,
            feedback_repeat=4,
        )

        self.assertEqual(len(feedback_examples), 3)
        self.assertEqual(artifact["source"], "mixed_feedback_synthetic_prior")
        self.assertEqual(artifact["training_summary"]["feedback_examples"], 3)
        self.assertEqual(artifact["training_summary"]["synthetic_examples"], 66)
        self.assertIn("feature_weights", artifact)


if __name__ == "__main__":
    unittest.main()
