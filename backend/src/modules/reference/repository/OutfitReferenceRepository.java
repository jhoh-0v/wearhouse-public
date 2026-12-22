package modules.reference.repository;

import java.util.UUID;
import modules.reference.entity.OutfitReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OutfitReferenceRepository extends JpaRepository<OutfitReferenceEntity, UUID> {

    boolean existsByIdAndUserId(UUID id, UUID userId);

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM outfits
            WHERE :clothingItemId = ANY(clothing_item_ids)
        )
        """, nativeQuery = true)
    boolean existsReferencingClothingItemId(@Param("clothingItemId") UUID clothingItemId);
}
