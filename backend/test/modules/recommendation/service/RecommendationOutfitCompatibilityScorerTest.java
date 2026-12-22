package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.junit.jupiter.api.Test;

class RecommendationOutfitCompatibilityScorerTest {

    private final RecommendationOutfitCompatibilityScorer scorer = new RecommendationOutfitCompatibilityScorer();

    @Test
    void compatibleWhenTopBottomSkeletonIsSatisfied() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("work");
        request.setTemperatureCelsius(16.0d);

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "business", "minimal"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "business"),
                item(ClothingCategory.SHOES, "black", ClothingSeason.ALL_SEASON, "classic")
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void compatibleWhenDressSkeletonIsSatisfied() {
        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.DRESS, "navy", ClothingSeason.ALL_SEASON, "classic"),
                item(ClothingCategory.SHOES, "black", ClothingSeason.ALL_SEASON, "classic")
            ),
            new GenerateRecommendationRequest()
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void compatibleWhenTopBottomOutfitHasNoFootwear() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("daily");
        request.setTemperatureCelsius(23.0d);

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "minimal"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void incompatibleWhenOnlySupportCategoriesAreSelected() {
        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.SHOES, "white", ClothingSeason.ALL_SEASON, "sporty"),
                item(ClothingCategory.BAG, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            new GenerateRecommendationRequest()
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void incompatibleWhenDuplicateCoreCategoriesAreSelected() {
        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "minimal"),
                item(ClothingCategory.TOP, "black", ClothingSeason.ALL_SEASON, "minimal"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            new GenerateRecommendationRequest()
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void learnedCompatibilityScorePromotesSharedStyleOutfit() {
        RecommendationOutfitCompatibilityScorer learnedScorer = new RecommendationOutfitCompatibilityScorer(
            new RecommendationCompatibilityModel(Map.of(
                "tag_shared:minimal", 20.0d
            ), 1.0d)
        );
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();

        double cohesiveScore = learnedScorer.score(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "minimal"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            request
        );
        double mixedScore = learnedScorer.score(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "street"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "formal")
            ),
            request
        );

        assertThat(cohesiveScore).isGreaterThan(mixedScore);
    }

    @Test
    void learnedCompatibilityScoreCannotOverrideInvalidSkeleton() {
        RecommendationOutfitCompatibilityScorer learnedScorer = new RecommendationOutfitCompatibilityScorer(
            new RecommendationCompatibilityModel(Map.of(
                "skeleton:support_only", 1000.0d
            ), 1.0d)
        );

        boolean compatible = learnedScorer.isCompatible(
            List.of(
                item(ClothingCategory.SHOES, "white", ClothingSeason.ALL_SEASON, "sporty"),
                item(ClothingCategory.BAG, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            new GenerateRecommendationRequest()
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void preferredStylePriorPromotesMatchingTaggedOutfit() {
        RecommendationOutfitCompatibilityScorer learnedScorer = new RecommendationOutfitCompatibilityScorer(
            new RecommendationCompatibilityModel(Map.of(
                "preferred_style:street|tag_any:street", 12.0d
            ), 1.0d)
        );
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setPreferredStyle("street");

        double matchingScore = learnedScorer.score(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "street"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "minimal")
            ),
            request
        );
        double neutralScore = learnedScorer.score(
            List.of(
                item(ClothingCategory.TOP, "white", ClothingSeason.ALL_SEASON, "minimal"),
                item(ClothingCategory.BOTTOM, "black", ClothingSeason.ALL_SEASON, "classic")
            ),
            request
        );

        assertThat(matchingScore).isGreaterThan(neutralScore);
    }

    @Test
    void incompatibleWhenFormalContextContainsShorts() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");
        request.setTemperatureCelsius(22.0d);

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON, "business", "formal"),
                item(ClothingCategory.BOTTOM, "Khaki shorts", "khaki", ClothingSeason.SUMMER, "casual")
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void compatibleWhenFormalContextUsesTitleSignalsWithoutStyleTags() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON),
                item(ClothingCategory.BOTTOM, "Black slacks", "black", ClothingSeason.ALL_SEASON),
                item(ClothingCategory.SHOES, "Leather loafer", "black", ClothingSeason.ALL_SEASON)
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void compatibleWhenFormalDressUsesTitleSignalsWithoutStyleTags() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.DRESS, "Arrow Woman Blue Dress", "navy", ClothingSeason.ALL_SEASON),
                item(ClothingCategory.SHOES, "Black formal shoes", "black", ClothingSeason.ALL_SEASON)
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void compatibleWhenExerciseUsesTrackPantsTitleSignalsWithoutStyleTags() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("exercise");
        request.setPreferredStyle("sporty");
        request.setTemperatureCelsius(28.0d);

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "Puma Men Grey T-shirt", "gray", ClothingSeason.SUMMER),
                item(
                    ClothingCategory.BOTTOM,
                    "Manchester United Men Solid Black Track Pants",
                    "black",
                    ClothingSeason.ALL_SEASON
                )
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void incompatibleWhenFormalContextContainsShortsWithoutStyleTags() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON),
                item(ClothingCategory.BOTTOM, "Khaki shorts", "khaki", ClothingSeason.SUMMER)
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void incompatibleWhenFormalContextContainsTrackPantsWithoutStyleTags() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON),
                item(
                    ClothingCategory.BOTTOM,
                    "Manchester United Men Solid Black Track Pants",
                    "black",
                    ClothingSeason.ALL_SEASON
                )
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void incompatibleWhenFormalContextContainsCasualTShirtTitle() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("면접");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White short sleeve t-shirt", "white", ClothingSeason.SUMMER),
                item(ClothingCategory.BOTTOM, "Black slacks", "black", ClothingSeason.ALL_SEASON)
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void compatibleWhenOnlySafeFormalPrimaryCanBeRecommended() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON)
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void incompatibleWhenExerciseContextReceivesFormalOutfit() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("exercise");
        request.setPreferredStyle("sporty");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON, "business"),
                item(ClothingCategory.BOTTOM, "Black slacks", "black", ClothingSeason.ALL_SEASON, "formal")
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void incompatibleWhenDateContextReceivesSportDominantOutfit() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("date");
        request.setPreferredStyle("date");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "Running jersey", "blue", ClothingSeason.SUMMER, "sporty"),
                item(ClothingCategory.BOTTOM, "Training shorts", "gray", ClothingSeason.SUMMER, "sporty")
            ),
            request
        );

        assertThat(compatible).isFalse();
    }

    @Test
    void compatibleWhenBusinessPreferredStyleExplainsTravelOutfit() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("travel");
        request.setPreferredStyle("business");

        boolean compatible = scorer.isCompatible(
            List.of(
                item(ClothingCategory.TOP, "White dress shirt", "white", ClothingSeason.ALL_SEASON, "business"),
                item(ClothingCategory.BOTTOM, "Black slacks", "black", ClothingSeason.ALL_SEASON, "business")
            ),
            request
        );

        assertThat(compatible).isTrue();
    }

    @Test
    void travelContextScoresTravelReadyBagAboveGenericClassicBag() {
        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("travel");
        request.setWeatherCondition("cloudy");
        request.setTemperatureCelsius(17.0d);
        request.setPreferredStyle("casual");

        double travelReadyScore = scorer.score(
            List.of(
                item(ClothingCategory.TOP, "Utility travel shirt", "beige", ClothingSeason.FALL, "casual", "outdoor"),
                item(ClothingCategory.BOTTOM, "Dark denim travel pants", "navy", ClothingSeason.ALL_SEASON, "casual"),
                item(ClothingCategory.SHOES, "Walking sneakers", "black", ClothingSeason.ALL_SEASON, "casual"),
                item(ClothingCategory.BAG, "Outdoor travel crossbody bag", "brown", ClothingSeason.ALL_SEASON, "casual", "outdoor")
            ),
            request
        );
        double genericBagScore = scorer.score(
            List.of(
                item(ClothingCategory.TOP, "Utility travel shirt", "beige", ClothingSeason.FALL, "casual", "outdoor"),
                item(ClothingCategory.BOTTOM, "Dark denim travel pants", "navy", ClothingSeason.ALL_SEASON, "casual"),
                item(ClothingCategory.SHOES, "Walking sneakers", "black", ClothingSeason.ALL_SEASON, "casual"),
                item(ClothingCategory.BAG, "Polished classic date handbag", "brown", ClothingSeason.ALL_SEASON, "classic", "date")
            ),
            request
        );

        assertThat(travelReadyScore).isGreaterThan(genericBagScore);
    }

    private ClothingItemReferenceEntity item(
        ClothingCategory category,
        String color,
        ClothingSeason season,
        String... styleTags
    ) {
        return item(category, null, color, season, styleTags);
    }

    private ClothingItemReferenceEntity item(
        ClothingCategory category,
        String title,
        String color,
        ClothingSeason season,
        String... styleTags
    ) {
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setId(UUID.randomUUID());
        item.setTitle(title);
        item.setCategory(category);
        item.setColor(color);
        item.setSeason(season);
        item.setStyleTags(styleTags);
        return item;
    }
}
