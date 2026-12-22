package modules.user.repository;

import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import modules.user.entity.UserEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<UserEntity, UUID> {

    boolean existsByEmail(String email);

    boolean existsByUsername(String username);

    Optional<UserEntity> findByEmail(String email);

    Optional<UserEntity> findByUsername(String username);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select user from UserEntity user where user.id = :id")
    Optional<UserEntity> findByIdForPaymentUpdate(UUID id);

    @Query(
        value = """
            select
                u.id as id,
                u.display_name as "displayName",
                u.profile_image_url as "profileImageUrl",
                count(distinct p.id) as "publicPostCount",
                count(distinct pl.id) as "receivedLikeCount"
            from users u
            join posts p on p.author_user_id = u.id
            left join post_likes pl on pl.post_id = p.id
            where u.id <> cast(:authenticatedUserId as uuid)
              and u.account_visibility = 'public'
              and p.visibility = 'public'
              and p.status = 'active'
              and not exists (
                  select 1
                  from user_blocks ub
                  where (
                      ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                      and ub.blocked_user_id = u.id
                  ) or (
                      ub.blocker_user_id = u.id
                      and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                  )
              )
            group by u.id, u.display_name, u.profile_image_url
            order by count(distinct pl.id) desc, count(distinct p.id) desc, max(p.created_at) desc
            """,
        countQuery = """
            select count(*)
            from (
                select u.id
                from users u
                join posts p on p.author_user_id = u.id
                where u.id <> cast(:authenticatedUserId as uuid)
                  and u.account_visibility = 'public'
                  and p.visibility = 'public'
                  and p.status = 'active'
                  and not exists (
                      select 1
                      from user_blocks ub
                      where (
                          ub.blocker_user_id = cast(:authenticatedUserId as uuid)
                          and ub.blocked_user_id = u.id
                      ) or (
                          ub.blocker_user_id = u.id
                          and ub.blocked_user_id = cast(:authenticatedUserId as uuid)
                      )
                  )
                group by u.id
            ) suggested_users
            """,
        nativeQuery = true
    )
    Page<SuggestedUserProjection> findSuggestedUsers(
        @Param("authenticatedUserId") UUID authenticatedUserId,
        Pageable pageable
    );
}
