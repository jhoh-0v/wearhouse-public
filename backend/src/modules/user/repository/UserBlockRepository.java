package modules.user.repository;

import java.util.Optional;
import java.util.UUID;
import modules.user.entity.UserBlockEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserBlockRepository extends JpaRepository<UserBlockEntity, UUID> {

    boolean existsByBlockerUserIdAndBlockedUserId(UUID blockerUserId, UUID blockedUserId);

    Optional<UserBlockEntity> findByBlockerUserIdAndBlockedUserId(UUID blockerUserId, UUID blockedUserId);

    Page<UserBlockEntity> findByBlockerUserId(UUID blockerUserId, Pageable pageable);
}
