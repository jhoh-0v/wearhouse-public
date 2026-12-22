package modules.recommendation.service;

import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;

public record RecommendationGenerationInput(
    String occasion,
    String weatherCondition,
    Double temperatureCelsius,
    String preferredStyle,
    List<UUID> excludedItemIds,
    List<CandidateItem> candidateItems,
    CandidateItem sourceMarketplaceItem,
    List<UUID> sourceOutfitItemIds,
    List<RecommendationPreferenceSignal> preferenceSignals,
    List<List<UUID>> recentRecommendationItemIds
) {

    public record CandidateItem(
        UUID id,
        String title,
        ClothingCategory category,
        String color,
        String material,
        String pattern,
        ClothingSeason season,
        List<String> styleTags,
        String brand
    ) {
    }
}
