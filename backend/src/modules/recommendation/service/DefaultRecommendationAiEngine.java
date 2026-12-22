package modules.recommendation.service;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import org.springframework.stereotype.Service;

@Service
public class DefaultRecommendationAiEngine implements RecommendationAiEngine {

    private final RecommendationAiClient recommendationAiClient;

    public DefaultRecommendationAiEngine(RecommendationAiClient recommendationAiClient) {
        this.recommendationAiClient = recommendationAiClient;
    }

    @Override
    public IntermediateRecommendationOutput generate(
        GenerateRecommendationRequest request,
        OutfitReferenceEntity sourceOutfit,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> availableOwnedClothingItems,
        List<RecommendationPreferenceSignal> preferenceSignals,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        RecommendationGenerationInput input = new RecommendationGenerationInput(
            request.getOccasion(),
            request.getWeatherCondition(),
            request.getTemperatureCelsius(),
            request.getPreferredStyle(),
            request.getExcludedItemIds(),
            availableOwnedClothingItems.stream()
                .map(this::toCandidateItem)
                .toList(),
            sourceMarketplaceItem == null ? null : toCandidateItem(sourceMarketplaceItem),
            sourceOutfit == null || sourceOutfit.getClothingItemIds() == null
                ? null
                : Arrays.asList(sourceOutfit.getClothingItemIds()),
            preferenceSignals,
            recentRecommendationItemIds
        );

        return recommendationAiClient.generate(input);
    }

    private RecommendationGenerationInput.CandidateItem toCandidateItem(
        ClothingItemReferenceEntity clothingItem
    ) {
        return new RecommendationGenerationInput.CandidateItem(
            clothingItem.getId(),
            clothingItem.getTitle(),
            clothingItem.getCategory(),
            clothingItem.getColor(),
            clothingItem.getMaterial(),
            clothingItem.getPattern(),
            clothingItem.getSeason(),
            clothingItem.getStyleTags() == null ? List.of() : Arrays.asList(clothingItem.getStyleTags()),
            clothingItem.getBrand()
        );
    }
}
