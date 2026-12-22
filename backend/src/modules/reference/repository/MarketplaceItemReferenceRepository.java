package modules.reference.repository;

import java.util.List;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceStatus;
import modules.reference.entity.MarketplaceItemReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MarketplaceItemReferenceRepository extends JpaRepository<MarketplaceItemReferenceEntity, UUID> {

    default boolean existsByClothingItemIdAndStatusNot(UUID clothingItemId, MarketplaceStatus status) {
        return existsByClothingItemIdAndStatusNotValue(clothingItemId, status.getApiValue());
    }

    @Query(value = """
        SELECT EXISTS (
            SELECT 1
            FROM marketplace_items
            WHERE clothing_item_id = :clothingItemId
              AND status <> :excludedStatus
        )
        """, nativeQuery = true)
    boolean existsByClothingItemIdAndStatusNotValue(
        @Param("clothingItemId") UUID clothingItemId,
        @Param("excludedStatus") String excludedStatus
    );

    default List<MarketplaceItemReferenceEntity> findAllBySellerUserIdAndStatusNot(
        UUID sellerUserId,
        MarketplaceStatus status
    ) {
        return findAllBySellerUserIdAndStatusNotValue(sellerUserId, status.getApiValue());
    }

    @Query(value = """
        SELECT *
        FROM marketplace_items
        WHERE seller_user_id = :sellerUserId
          AND status <> :excludedStatus
        """, nativeQuery = true)
    List<MarketplaceItemReferenceEntity> findAllBySellerUserIdAndStatusNotValue(
        @Param("sellerUserId") UUID sellerUserId,
        @Param("excludedStatus") String excludedStatus
    );
}
