package modules.recommendation.dto;

import java.util.UUID;

public record DeleteRecommendationResponseData(
    UUID id,
    boolean deleted
) {
}
