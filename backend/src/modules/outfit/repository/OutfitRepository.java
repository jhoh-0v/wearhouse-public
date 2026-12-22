package modules.outfit.repository;

import java.util.Optional;
import java.util.UUID;
import modules.outfit.entity.OutfitEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OutfitRepository extends JpaRepository<OutfitEntity, UUID> {

    Page<OutfitEntity> findByUserId(UUID userId, Pageable pageable);

    long countByUserId(UUID userId);

    Optional<OutfitEntity> findFirstByUserIdOrderByCreatedAtDesc(UUID userId);
}
