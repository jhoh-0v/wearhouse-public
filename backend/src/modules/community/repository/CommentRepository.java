package modules.community.repository;

import java.util.UUID;
import modules.community.entity.CommentEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommentRepository extends JpaRepository<CommentEntity, UUID> {

    Page<CommentEntity> findByPostId(UUID postId, Pageable pageable);

    long countByPostId(UUID postId);
}
