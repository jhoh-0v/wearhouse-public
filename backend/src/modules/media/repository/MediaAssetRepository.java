package modules.media.repository;

import java.util.UUID;
import modules.media.entity.MediaAssetEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface MediaAssetRepository extends JpaRepository<MediaAssetEntity, UUID>, JpaSpecificationExecutor<MediaAssetEntity> {
}
