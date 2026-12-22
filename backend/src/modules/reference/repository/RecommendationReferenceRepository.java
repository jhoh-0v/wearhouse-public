package modules.reference.repository;

import java.util.UUID;
import modules.reference.entity.RecommendationReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RecommendationReferenceRepository extends JpaRepository<RecommendationReferenceEntity, UUID> {

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM recommendations
            WHERE :clothingItemId = ANY(recommended_item_ids)
        )
        """, nativeQuery = true)
    boolean existsReferencingClothingItemId(@Param("clothingItemId") UUID clothingItemId);

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM recommendations
            WHERE context ->> 'sourceOutfitId' = CAST(:outfitId AS text)
               OR context ->> 'source_outfit_id' = CAST(:outfitId AS text)
        )
        """, nativeQuery = true)
    boolean existsReferencingOutfitId(@Param("outfitId") UUID outfitId);
}
