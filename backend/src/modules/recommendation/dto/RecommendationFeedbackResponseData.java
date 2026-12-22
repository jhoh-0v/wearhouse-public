package modules.recommendation.dto;

import java.time.Instant;
import java.util.UUID;
import modules.recommendation.entity.FeedbackType;

public record RecommendationFeedbackResponseData(
    UUID id,
    UUID recommendationId,
    UUID userId,
    FeedbackType feedbackType,
    Instant createdAt
) {
}
