package modules.recommendation.mapper;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.recommendation.dto.RecommendationResponseData;
import modules.recommendation.entity.RecommendationContextData;
import modules.recommendation.entity.RecommendationEntity;
import modules.recommendation.entity.RecommendationStatus;
import modules.recommendation.entity.RecommendationType;
import modules.recommendation.service.IntermediateRecommendationOutput;
import org.springframework.stereotype.Component;

@Component
public class RecommendationMapper {

    public RecommendationContextData toContext(GenerateRecommendationRequest request) {
        return toContext(request, null);
    }

    public RecommendationContextData toContext(GenerateRecommendationRequest request, UUID sourcePostId) {
        RecommendationContextData context = new RecommendationContextData();
        context.setOccasion(request.getOccasion());
        context.setWeatherCondition(request.getWeatherCondition());
        context.setTemperatureCelsius(request.getTemperatureCelsius());
        context.setPreferredStyle(request.getPreferredStyle());
        context.setExcludedItemIds(request.getExcludedItemIds());
        context.setSourceOutfitId(request.getSourceOutfitId());
        context.setSourcePostId(sourcePostId);
        context.setSourceMarketplaceItemId(request.getSourceMarketplaceItemId());
        return context;
    }

    public RecommendationEntity toNewEntity(
        UUID authenticatedUserId,
        RecommendationContextData context,
        List<UUID> recommendedItemIds,
        IntermediateRecommendationOutput output,
        Instant now
    ) {
        RecommendationEntity entity = new RecommendationEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(authenticatedUserId);
        entity.setRecommendationType(RecommendationType.outfit_suggestion);
        entity.setGeneratedAt(now);
        entity.setContext(context);
        entity.setRecommendedItemIds(recommendedItemIds.toArray(UUID[]::new));
        entity.setRationale(output.rationale());
        entity.setConfidenceScore(output.confidenceScore());
        entity.setStatus(RecommendationStatus.generated);
        return entity;
    }

    public RecommendationResponseData toResponse(RecommendationEntity entity) {
        return new RecommendationResponseData(
            entity.getId(),
            entity.getUserId(),
            entity.getRecommendationType(),
            entity.getGeneratedAt(),
            entity.getContext(),
            Arrays.asList(entity.getRecommendedItemIds()),
            entity.getRationale(),
            entity.getConfidenceScore(),
            entity.getStatus()
        );
    }
}
