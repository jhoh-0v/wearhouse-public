package modules.recommendation.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.recommendation.dto.CreateRecommendationFeedbackRequest;
import modules.recommendation.dto.RecommendationFeedbackResponseData;
import modules.recommendation.entity.RecommendationFeedbackEntity;
import org.springframework.stereotype.Component;

@Component
public class RecommendationFeedbackMapper {

    public RecommendationFeedbackEntity toNewEntity(
        UUID recommendationId,
        UUID authenticatedUserId,
        CreateRecommendationFeedbackRequest request,
        Instant now
    ) {
        RecommendationFeedbackEntity entity = new RecommendationFeedbackEntity();
        entity.setId(UUID.randomUUID());
        entity.setRecommendationId(recommendationId);
        entity.setUserId(authenticatedUserId);
        entity.setFeedbackType(request.getFeedbackType());
        entity.setCreatedAt(now);
        return entity;
    }

    public RecommendationFeedbackResponseData toResponse(RecommendationFeedbackEntity entity) {
        return new RecommendationFeedbackResponseData(
            entity.getId(),
            entity.getRecommendationId(),
            entity.getUserId(),
            entity.getFeedbackType(),
            entity.getCreatedAt()
        );
    }
}
