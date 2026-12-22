package modules.recommendation.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import modules.recommendation.entity.RecommendationEntity;
import modules.recommendation.entity.RecommendationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecommendationRepository extends JpaRepository<RecommendationEntity, UUID> {

    Optional<RecommendationEntity> findByIdAndUserId(UUID id, UUID userId);

    List<RecommendationEntity> findByUserIdAndIdIn(UUID userId, Collection<UUID> ids);

    Page<RecommendationEntity> findByUserIdAndStatusNot(
        UUID userId,
        RecommendationStatus status,
        Pageable pageable
    );
}
