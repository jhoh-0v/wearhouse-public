package modules.recommendation.service;

import java.util.List;
import java.util.UUID;

public record IntermediateRecommendationOutput(
    UUID topItemId,
    UUID bottomItemId,
    UUID outerItemId,
    UUID shoesItemId,
    String rationale,
    Double confidenceScore,
    List<UUID> recommendedItemIds
) {
    public IntermediateRecommendationOutput(
        UUID topItemId,
        UUID bottomItemId,
        UUID outerItemId,
        UUID shoesItemId,
        String rationale,
        Double confidenceScore
    ) {
        this(topItemId, bottomItemId, outerItemId, shoesItemId, rationale, confidenceScore, null);
    }
}
