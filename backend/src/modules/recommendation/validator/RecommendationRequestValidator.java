package modules.recommendation.validator;

import com.wearhouse.backend.config.ApiException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import modules.recommendation.service.IntermediateRecommendationOutput;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class RecommendationRequestValidator {

    private static final double MIN_CONFIDENCE_SCORE = 0.0d;
    private static final double MAX_CONFIDENCE_SCORE = 1.0d;

    public void validateExcludedItemIds(List<UUID> excludedItemIds) {
        if (excludedItemIds == null) {
            return;
        }

        Set<UUID> uniqueIds = new LinkedHashSet<>(excludedItemIds);
        if (uniqueIds.size() != excludedItemIds.size()) {
            throw new ApiException(
                "RECOMMENDATION_INVALID_CONTEXT",
                "Recommendation context is invalid.",
                HttpStatus.BAD_REQUEST
            );
        }
    }

    public void validateGeneratedRecommendationOutput(IntermediateRecommendationOutput output) {
        if (output == null) {
            throw generationFailed();
        }
    }

    public List<UUID> validateGeneratedRecommendationItems(
        List<UUID> normalizedIds,
        List<UUID> allowedClothingItemIds
    ) {
        if (normalizedIds.isEmpty()) {
            throw generationFailed();
        }

        Set<UUID> uniqueIds = new LinkedHashSet<>(normalizedIds);
        if (uniqueIds.size() != normalizedIds.size()) {
            throw generationFailed();
        }

        for (UUID recommendationItemId : normalizedIds) {
            if (!allowedClothingItemIds.contains(recommendationItemId)) {
                throw new ApiException(
                    "RECOMMENDATION_ITEM_REFERENCE_INVALID",
                    "Recommendation references invalid clothing items.",
                    HttpStatus.BAD_REQUEST
                );
            }
        }

        return new ArrayList<>(uniqueIds);
    }

    public void validateConfidenceScore(Double confidenceScore) {
        if (confidenceScore == null) {
            return;
        }

        if (confidenceScore < MIN_CONFIDENCE_SCORE || confidenceScore > MAX_CONFIDENCE_SCORE) {
            throw generationFailed();
        }
    }

    private ApiException generationFailed() {
        return new ApiException(
            "RECOMMENDATION_GENERATION_FAILED",
            "Recommendation generation failed.",
            HttpStatus.BAD_REQUEST
        );
    }
}
