package modules.marketplace.repository;

import java.util.UUID;
import modules.marketplace.entity.MarketplaceItemEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface MarketplaceItemRepository
    extends JpaRepository<MarketplaceItemEntity, UUID>, JpaSpecificationExecutor<MarketplaceItemEntity> {

    long countBySellerUserId(UUID sellerUserId);
}
