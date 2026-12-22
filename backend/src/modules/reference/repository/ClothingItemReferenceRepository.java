package modules.reference.repository;

import java.util.UUID;
import java.util.List;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ClothingItemReferenceRepository extends JpaRepository<ClothingItemReferenceEntity, UUID> {

    boolean existsByIdAndUserId(UUID id, UUID userId);

    List<ClothingItemReferenceEntity> findAllByUserId(UUID userId);

    List<ClothingItemReferenceEntity> findAllByIdIn(List<UUID> ids);
}
