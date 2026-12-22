package modules.community.repository;

import java.util.UUID;
import modules.community.entity.PostEntity;
import modules.community.entity.PostStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PostRepository extends JpaRepository<PostEntity, UUID>, JpaSpecificationExecutor<PostEntity> {

    long countByAuthorUserIdAndStatus(UUID authorUserId, PostStatus status);

    @Query(
        value = """
            select exists (
            select 1
                from posts p
                join users u on u.id = p.author_user_id
                where p.visibility = 'public'
                  and p.status = 'active'
                  and u.account_visibility = 'public'
                  and p.media_asset_ids is not null
                  and cast(:mediaAssetId as uuid) = any(p.media_asset_ids)
            )
            """,
        nativeQuery = true
    )
    boolean existsActivePublicPostReferencingMediaAsset(@Param("mediaAssetId") UUID mediaAssetId);

    @Query(
        value = """
            select p.*
            from posts p
            join users u on u.id = p.author_user_id
            where (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
            )
              and (:visibility is null or p.visibility = :visibility)
              and (:authorUserId is null or p.author_user_id = cast(:authorUserId as uuid))
              and (:status is null or p.status = :status)
              and (:status is not null or p.status <> 'deleted')
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            order by p.created_at desc
            """,
        countQuery = """
            select count(*)
            from posts p
            join users u on u.id = p.author_user_id
            where (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
            )
              and (:visibility is null or p.visibility = :visibility)
              and (:authorUserId is null or p.author_user_id = cast(:authorUserId as uuid))
              and (:status is null or p.status = :status)
              and (:status is not null or p.status <> 'deleted')
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            """,
        nativeQuery = true
    )
    Page<PostEntity> findVisiblePostsOrderByCreatedAt(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        @Param("visibility") String visibility,
        @Param("authorUserId") UUID authorUserId,
        @Param("status") String status,
        Pageable pageable
    );

    @Query(
        value = """
            select p.*
            from posts p
            join users u on u.id = p.author_user_id
            left join post_likes pl on pl.post_id = p.id
            where (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
            )
              and (:visibility is null or p.visibility = :visibility)
              and (:authorUserId is null or p.author_user_id = cast(:authorUserId as uuid))
              and (:status is null or p.status = :status)
              and (:status is not null or p.status <> 'deleted')
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            group by p.id
            order by count(pl.id) desc, p.created_at desc
            """,
        countQuery = """
            select count(*)
            from posts p
            join users u on u.id = p.author_user_id
            where (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
            )
              and (:visibility is null or p.visibility = :visibility)
              and (:authorUserId is null or p.author_user_id = cast(:authorUserId as uuid))
              and (:status is null or p.status = :status)
              and (:status is not null or p.status <> 'deleted')
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            """,
        nativeQuery = true
    )
    Page<PostEntity> findVisiblePostsOrderByPopularity(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        @Param("visibility") String visibility,
        @Param("authorUserId") UUID authorUserId,
        @Param("status") String status,
        Pageable pageable
    );

    @Query(
        value = """
            select p.*
            from posts p
            join users u on u.id = p.author_user_id
            left join post_likes pl on pl.post_id = p.id
            left join comments c on c.post_id = p.id
            where p.author_user_id <> cast(:authenticatedUserId as uuid)
              and p.visibility = 'public'
              and p.status = 'active'
              and u.account_visibility = 'public'
              and not exists (
                  select 1
                  from user_blocks ub
                  where (
                      ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                      and ub.blocked_user_id = p.author_user_id
                  ) or (
                      ub.blocker_user_id = p.author_user_id
                      and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                  )
              )
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            group by p.id
            order by count(distinct pl.id) desc, count(distinct c.id) desc, p.created_at desc
            """,
        countQuery = """
            select count(*)
            from posts p
            join users u on u.id = p.author_user_id
            where p.author_user_id <> cast(:authenticatedUserId as uuid)
              and p.visibility = 'public'
              and p.status = 'active'
              and u.account_visibility = 'public'
              and not exists (
                  select 1
                  from user_blocks ub
                  where (
                      ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                      and ub.blocked_user_id = p.author_user_id
                  ) or (
                      ub.blocker_user_id = p.author_user_id
                      and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                  )
              )
              and not exists (
                  select 1
                  from post_hides ph
                  where ph.user_id = cast(:authenticatedUserId as uuid)
                    and ph.post_id = p.id
              )
            """,
        nativeQuery = true
    )
    Page<PostEntity> findDiscoverPosts(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        Pageable pageable
    );

    @Query(
        value = """
            select p.*
            from posts p
            join post_bookmarks pb on pb.post_id = p.id
            join users u on u.id = p.author_user_id
            where pb.user_id = cast(:authenticatedUserId as uuid)
              and (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
              )
              and p.status <> 'deleted'
            order by pb.created_at desc
            """,
        countQuery = """
            select count(*)
            from posts p
            join post_bookmarks pb on pb.post_id = p.id
            join users u on u.id = p.author_user_id
            where pb.user_id = cast(:authenticatedUserId as uuid)
              and (
                p.author_user_id = cast(:authenticatedUserId as uuid)
                or (
                    p.visibility = 'public'
                    and u.account_visibility = 'public'
                    and not exists (
                        select 1
                        from user_blocks ub
                        where (
                            ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                            and ub.blocked_user_id = p.author_user_id
                        ) or (
                            ub.blocker_user_id = p.author_user_id
                            and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                        )
                    )
                )
              )
              and p.status <> 'deleted'
            """,
        nativeQuery = true
    )
    Page<PostEntity> findVisibleBookmarkedPosts(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        Pageable pageable
    );

    @Query(
        value = """
            select p.*
            from posts p
            join post_hides ph on ph.post_id = p.id
            where ph.user_id = cast(:authenticatedUserId as uuid)
              and p.status <> 'deleted'
            order by ph.created_at desc
            """,
        countQuery = """
            select count(*)
            from posts p
            join post_hides ph on ph.post_id = p.id
            where ph.user_id = cast(:authenticatedUserId as uuid)
              and p.status <> 'deleted'
            """,
        nativeQuery = true
    )
    Page<PostEntity> findHiddenPosts(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        Pageable pageable
    );
}
