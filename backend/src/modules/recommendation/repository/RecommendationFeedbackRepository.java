package modules.recommendation.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import modules.recommendation.entity.RecommendationFeedbackEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecommendationFeedbackRepository extends JpaRepository<RecommendationFeedbackEntity, UUID> {

    Optional<RecommendationFeedbackEntity> findByRecommendationIdAndUserId(UUID recommendationId, UUID userId);

    List<RecommendationFeedbackEntity> findTop30ByUserIdOrderByCreatedAtDesc(UUID userId);
}
