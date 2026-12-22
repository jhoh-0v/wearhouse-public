package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.junit.jupiter.api.Test;

class LocalRecommendationAiClientTest {

    private final LocalRecommendationAiClient client = new LocalRecommendationAiClient();

    @Test
    void generateUsesRankedCandidateOrderAndBalancesCoreCategories() {
        UUID bottomId = UUID.randomUUID();
        UUID topId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();
        UUID outerId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "work",
            null,
            null,
            "minimal",
            List.of(),
            List.of(
                candidate(bottomId, ClothingCategory.BOTTOM),
                candidate(topId, ClothingCategory.TOP),
                candidate(shoesId, ClothingCategory.SHOES),
                candidate(outerId, ClothingCategory.OUTERWEAR)
            ),
            null,
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.topItemId()).isEqualTo(topId);
        assertThat(output.bottomItemId()).isEqualTo(bottomId);
        assertThat(output.outerItemId()).isEqualTo(outerId);
        assertThat(output.shoesItemId()).isEqualTo(shoesId);
    }

    @Test
    void generatePrioritizesSourceOutfitItemsWhenStillAvailable() {
        UUID firstRankedId = UUID.randomUUID();
        UUID sourceTopId = UUID.randomUUID();
        UUID sourceBottomId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "class",
            null,
            null,
            null,
            List.of(),
            List.of(
                candidate(firstRankedId, ClothingCategory.TOP),
                candidate(sourceTopId, ClothingCategory.TOP),
                candidate(sourceBottomId, ClothingCategory.BOTTOM)
            ),
            null,
            List.of(sourceTopId, sourceBottomId),
            List.of(),
            List.of()
        ));

        assertThat(output.topItemId()).isEqualTo(sourceTopId);
        assertThat(output.bottomItemId()).isEqualTo(sourceBottomId);
    }

    @Test
    void generateUsesDressSkeletonWhenTopBottomPairIsUnavailable() {
        UUID topId = UUID.randomUUID();
        UUID dressId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "date",
            null,
            null,
            null,
            List.of(),
            List.of(
                candidate(topId, ClothingCategory.TOP),
                candidate(dressId, ClothingCategory.DRESS),
                candidate(shoesId, ClothingCategory.SHOES)
            ),
            null,
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.topItemId()).isEqualTo(dressId);
        assertThat(output.bottomItemId()).isEqualTo(shoesId);
    }

    @Test
    void generateDoesNotAppendExtraDuplicateCoreCategories() {
        UUID firstTopId = UUID.randomUUID();
        UUID firstBottomId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();
        UUID secondTopId = UUID.randomUUID();
        UUID secondBottomId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "daily",
            null,
            null,
            "minimal",
            List.of(),
            List.of(
                candidate(firstTopId, ClothingCategory.TOP),
                candidate(firstBottomId, ClothingCategory.BOTTOM),
                candidate(shoesId, ClothingCategory.SHOES),
                candidate(secondTopId, ClothingCategory.TOP),
                candidate(secondBottomId, ClothingCategory.BOTTOM)
            ),
            null,
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.recommendedItemIds()).containsExactly(firstTopId, firstBottomId, shoesId);
    }

    @Test
    void generateSkipsCasualOnlyBottomForFormalContextAndFallsBackToSafePrimary() {
        UUID formalTopId = UUID.randomUUID();
        UUID shortsId = UUID.randomUUID();
        UUID hoodieId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "interview",
            "clear",
            22.0d,
            "business",
            List.of(),
            List.of(
                candidate(shortsId, "Khaki shorts", ClothingCategory.BOTTOM, List.of("casual")),
                candidate(hoodieId, "Training hoodie", ClothingCategory.TOP, List.of("sporty")),
                candidate(formalTopId, "White dress shirt", ClothingCategory.TOP, List.of("business", "formal"))
            ),
            null,
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.recommendedItemIds()).containsExactly(formalTopId);
    }

    @Test
    void generateIncludesBagForTravelContextWhenRankedCandidateContainsOne() {
        UUID topId = UUID.randomUUID();
        UUID bottomId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();
        UUID bagId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "travel",
            "cloudy",
            17.0d,
            "casual",
            List.of(),
            List.of(
                candidate(topId, "Utility travel shirt", ClothingCategory.TOP, List.of("casual", "outdoor")),
                candidate(bottomId, "Dark denim travel pants", ClothingCategory.BOTTOM, List.of("casual")),
                candidate(shoesId, "Walking sneakers", ClothingCategory.SHOES, List.of("casual", "sporty")),
                candidate(bagId, "Outdoor travel crossbody bag", ClothingCategory.BAG, List.of("casual", "outdoor"))
            ),
            null,
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.recommendedItemIds()).containsExactly(topId, bottomId, shoesId, bagId);
    }

    @Test
    void generateAvoidsMostRecentItemsWhenComparableAlternativesExist() {
        UUID recentTopId = UUID.randomUUID();
        UUID recentBottomId = UUID.randomUUID();
        UUID freshTopId = UUID.randomUUID();
        UUID freshBottomId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "daily",
            null,
            null,
            "minimal",
            List.of(),
            List.of(
                candidate(recentTopId, ClothingCategory.TOP),
                candidate(recentBottomId, ClothingCategory.BOTTOM),
                candidate(freshTopId, ClothingCategory.TOP),
                candidate(freshBottomId, ClothingCategory.BOTTOM)
            ),
            null,
            null,
            List.of(),
            List.of(List.of(recentTopId, recentBottomId))
        ));

        assertThat(output.recommendedItemIds()).containsExactly(freshTopId, freshBottomId);
    }

    @Test
    void generateUsesMarketplaceSourceAsFixedItemAndReturnsComplementsOnly() {
        UUID marketplaceTopId = UUID.randomUUID();
        UUID duplicateTopId = UUID.randomUUID();
        UUID bottomId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();

        IntermediateRecommendationOutput output = client.generate(new RecommendationGenerationInput(
            "daily",
            null,
            null,
            "minimal",
            List.of(),
            List.of(
                candidate(duplicateTopId, ClothingCategory.TOP),
                candidate(bottomId, ClothingCategory.BOTTOM),
                candidate(shoesId, ClothingCategory.SHOES)
            ),
            candidate(marketplaceTopId, ClothingCategory.TOP),
            null,
            List.of(),
            List.of()
        ));

        assertThat(output.recommendedItemIds()).containsExactly(bottomId, shoesId);
        assertThat(output.recommendedItemIds()).doesNotContain(marketplaceTopId, duplicateTopId);
    }

    private RecommendationGenerationInput.CandidateItem candidate(UUID id, ClothingCategory category) {
        return candidate(id, null, category, List.of("minimal"));
    }

    private RecommendationGenerationInput.CandidateItem candidate(
        UUID id,
        String title,
        ClothingCategory category,
        List<String> styleTags
    ) {
        return new RecommendationGenerationInput.CandidateItem(
            id,
            title,
            category,
            "black",
            null,
            null,
            ClothingSeason.ALL_SEASON,
            styleTags,
            null
        );
    }
}
