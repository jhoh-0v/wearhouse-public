import unittest

from ai.pipelines.train_outfit_compatibility_weights import (
    OutfitItem,
    RecommendationContext,
    TrainingExample,
    canonical_category,
    extract_features,
    skeleton_name,
    train_artifact,
)


class OutfitCompatibilityTrainingTest(unittest.TestCase):
    def test_extract_features_includes_skeleton_pairs_and_shared_tags(self):
        items = (
            OutfitItem("top", "white", "all_season", ("minimal", "business")),
            OutfitItem("bottom", "black", "all_season", ("minimal",)),
            OutfitItem("shoes", "black", "all_season", ("classic",)),
        )

        features = extract_features(items, RecommendationContext("work", "rain", 9.0, "minimal"))

        self.assertEqual(features["skeleton:top_bottom"], 1.0)
        self.assertEqual(features["category_pair:bottom+top"], 1.0)
        self.assertEqual(features["category_pair:shoes+top"], 1.0)
        self.assertEqual(features["tag_shared:minimal"], 1.0)
        self.assertEqual(features["preferred_style:minimal|tag_any:minimal"], 1.0)
        self.assertEqual(features["preferred_style:minimal|tag_shared:minimal"], 1.0)
        self.assertEqual(features["occasion:work|tag_shared:minimal"], 1.0)
        self.assertEqual(features["temp:cold|has:top"], 1.0)
        self.assertEqual(features["weather:rain|has:shoes"], 1.0)

    def test_skeleton_detects_support_only_and_duplicate_core(self):
        support_only = (
            OutfitItem("shoes", "white", "summer", ("sporty",)),
            OutfitItem("bag", "black", "all_season", ("minimal",)),
        )
        duplicate_core = (
            OutfitItem("top", "white", "all_season", ("minimal",)),
            OutfitItem("top", "black", "all_season", ("minimal",)),
            OutfitItem("bottom", "black", "all_season", ("minimal",)),
        )

        self.assertEqual(skeleton_name(support_only), "support_only")
        self.assertEqual(skeleton_name(duplicate_core), "duplicate_core")

    def test_category_mapping_skips_non_clothing_polyvore_categories(self):
        self.assertEqual(canonical_category("Ankle Booties", "suede short boots"), "boots")
        self.assertEqual(canonical_category("Shoulder Bags", "leather shoulder bag"), "bag")
        self.assertIsNone(canonical_category("Lipstick", "matte lipstick"))

    def test_training_artifact_learns_valid_skeleton_direction(self):
        examples = [
            TrainingExample((
                OutfitItem("top", "white", "all_season", ("minimal",)),
                OutfitItem("bottom", "black", "all_season", ("minimal",)),
                OutfitItem("shoes", "black", "all_season", ("classic",)),
            ), RecommendationContext(), 1.0),
            TrainingExample((
                OutfitItem("dress", "navy", "all_season", ("classic",)),
                OutfitItem("shoes", "black", "all_season", ("classic",)),
            ), RecommendationContext(), 1.0),
            TrainingExample((
                OutfitItem("top", "orange", "summer", ("street",)),
                OutfitItem("top", "purple", "summer", ("sporty",)),
                OutfitItem("bottom", "red", "summer", ("street",)),
            ), RecommendationContext(), 0.0),
            TrainingExample((
                OutfitItem("shoes", "white", "summer", ("sporty",)),
                OutfitItem("bag", "green", "all_season", ("outdoor",)),
            ), RecommendationContext(), 0.0),
            TrainingExample((
                OutfitItem("top", "black", "all_season", ("business",)),
                OutfitItem("bottom", "navy", "all_season", ("business",)),
            ), RecommendationContext(), 1.0),
            TrainingExample((
                OutfitItem("accessory", "yellow", "all_season", ("street",)),
                OutfitItem("bag", "purple", "all_season", ("street",)),
            ), RecommendationContext(), 0.0),
        ]

        artifact = train_artifact(examples=examples, epochs=160, seed=42)
        weights = artifact["feature_weights"]

        self.assertEqual(artifact["version"], "recommendation_outfit_compatibility_weights_v1")
        self.assertGreater(weights["skeleton:top_bottom"], 0.0)
        self.assertGreater(weights["skeleton:dress"], 0.0)
        self.assertLess(weights["skeleton:support_only"], 0.0)
        self.assertGreater(weights["preferred_style:minimal|tag_any:minimal"], 0.0)
        self.assertGreater(weights["preferred_style:minimal|tag_shared:minimal"], 0.0)


if __name__ == "__main__":
    unittest.main()
