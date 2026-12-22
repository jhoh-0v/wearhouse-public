package modules.recommendation.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.recommendation.entity.RecommendationContextData;
import modules.recommendation.entity.RecommendationStatus;
import modules.recommendation.entity.RecommendationType;

public record RecommendationResponseData(
    UUID id,
    UUID userId,
    RecommendationType recommendationType,
    Instant generatedAt,
    RecommendationContextData context,
    List<UUID> recommendedItemIds,
    String rationale,
    Double confidenceScore,
    RecommendationStatus status
) {
}
