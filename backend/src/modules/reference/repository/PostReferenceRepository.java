package modules.reference.repository;

import java.util.UUID;
import modules.reference.entity.PostReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PostReferenceRepository extends JpaRepository<PostReferenceEntity, UUID> {

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM posts
            WHERE status <> 'deleted'
              AND :clothingItemId = ANY(clothing_item_ids)
        )
        """, nativeQuery = true)
    boolean existsReferencingClothingItemId(@Param("clothingItemId") UUID clothingItemId);

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM posts
            WHERE outfit_id = CAST(:outfitId AS uuid)
        )
        """, nativeQuery = true)
    boolean existsReferencingOutfitId(@Param("outfitId") UUID outfitId);
}
