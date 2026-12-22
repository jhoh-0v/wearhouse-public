package modules.community.repository;

import java.util.Optional;
import java.util.UUID;
import modules.community.entity.PostReportEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PostReportRepository extends JpaRepository<PostReportEntity, UUID> {

    Optional<PostReportEntity> findByPostIdAndReporterUserId(UUID postId, UUID reporterUserId);
}
