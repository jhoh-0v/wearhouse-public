package modules.community.repository;

import java.util.Optional;
import java.util.UUID;
import modules.community.entity.PostBookmarkEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PostBookmarkRepository extends JpaRepository<PostBookmarkEntity, UUID> {

    long countByPostId(UUID postId);

    boolean existsByPostIdAndUserId(UUID postId, UUID userId);

    Optional<PostBookmarkEntity> findByPostIdAndUserId(UUID postId, UUID userId);
}
