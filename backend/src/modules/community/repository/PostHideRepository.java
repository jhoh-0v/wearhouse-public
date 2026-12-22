package modules.community.repository;

import java.util.Optional;
import java.util.UUID;
import modules.community.entity.PostHideEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PostHideRepository extends JpaRepository<PostHideEntity, UUID> {

    boolean existsByPostIdAndUserId(UUID postId, UUID userId);

    Optional<PostHideEntity> findByPostIdAndUserId(UUID postId, UUID userId);
}
