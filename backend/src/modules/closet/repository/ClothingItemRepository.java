package modules.closet.repository;

import java.util.Optional;
import java.util.UUID;
import modules.closet.entity.ClothingItemEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClothingItemRepository extends JpaRepository<ClothingItemEntity, UUID>, JpaSpecificationExecutor<ClothingItemEntity> {

    long countByUserId(UUID userId);

    @Query(
        value = """
            select brand
            from clothing_items
            where user_id = cast(:userId as uuid)
              and brand is not null
              and btrim(brand) <> ''
            group by brand
            order by count(*) desc, max(updated_at) desc
            limit 1
            """,
        nativeQuery = true
    )
    Optional<String> findPreferredBrand(@Param("userId") UUID userId);

    @Query(
        value = """
            select color
            from clothing_items
            where user_id = cast(:userId as uuid)
              and color is not null
              and btrim(color) <> ''
            group by color
            order by count(*) desc, max(updated_at) desc
            limit 1
            """,
        nativeQuery = true
    )
    Optional<String> findPreferredColor(@Param("userId") UUID userId);
}
