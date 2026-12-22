package modules.community.repository;

import java.util.Optional;
import java.util.UUID;
import modules.community.entity.PostLikeEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PostLikeRepository extends JpaRepository<PostLikeEntity, UUID> {

    long countByPostId(UUID postId);

    boolean existsByPostIdAndUserId(UUID postId, UUID userId);

    Optional<PostLikeEntity> findByPostIdAndUserId(UUID postId, UUID userId);

    @Query(
        value = """
            select count(pl.id)
            from post_likes pl
            join posts p on p.id = pl.post_id
            where p.author_user_id = cast(:authorUserId as uuid)
              and p.status = 'active'
            """,
        nativeQuery = true
    )
    long countReceivedLikesByAuthorUserId(@Param("authorUserId") UUID authorUserId);
}
