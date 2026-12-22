package modules.reference.repository;

import java.util.UUID;
import modules.reference.entity.MediaAssetReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MediaAssetReferenceRepository extends JpaRepository<MediaAssetReferenceEntity, UUID> {
}
