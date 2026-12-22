package modules.marketplace.repository;

import java.util.UUID;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.marketplace.entity.MarketplaceStatus;
import org.springframework.data.jpa.domain.Specification;

public final class MarketplaceItemSpecifications {

    private MarketplaceItemSpecifications() {
    }

    public static Specification<MarketplaceItemEntity> hasStatus(MarketplaceStatus status) {
        return (root, query, criteriaBuilder) ->
            status == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("status"), status);
    }

    public static Specification<MarketplaceItemEntity> hasSeller(UUID sellerUserId) {
        return (root, query, criteriaBuilder) ->
            sellerUserId == null
                ? criteriaBuilder.conjunction()
                : criteriaBuilder.equal(root.get("sellerUserId"), sellerUserId);
    }

    public static Specification<MarketplaceItemEntity> hasCondition(MarketplaceCondition condition) {
        return (root, query, criteriaBuilder) ->
            condition == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("condition"), condition);
    }
}
