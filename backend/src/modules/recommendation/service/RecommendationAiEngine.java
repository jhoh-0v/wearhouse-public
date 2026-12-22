package modules.recommendation.service;

import java.util.List;
import java.util.UUID;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;

public interface RecommendationAiEngine {

    IntermediateRecommendationOutput generate(
        GenerateRecommendationRequest request,
        OutfitReferenceEntity sourceOutfit,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> availableOwnedClothingItems,
        List<RecommendationPreferenceSignal> preferenceSignals,
        List<List<UUID>> recentRecommendationItemIds
    );
}
