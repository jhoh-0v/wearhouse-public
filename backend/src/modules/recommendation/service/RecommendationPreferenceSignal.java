package modules.recommendation.service;

import java.util.List;
import java.util.UUID;
import modules.recommendation.entity.FeedbackType;

public record RecommendationPreferenceSignal(
    List<UUID> recommendedItemIds,
    FeedbackType feedbackType
) {
}
