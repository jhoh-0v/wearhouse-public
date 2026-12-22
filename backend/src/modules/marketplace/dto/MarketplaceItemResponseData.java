package modules.marketplace.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceStatus;

public record MarketplaceItemResponseData(
    UUID id,
    UUID sellerUserId,
    UUID clothingItemId,
    String title,
    String description,
    BigDecimal price,
    String currency,
    MarketplaceCondition condition,
    MarketplaceStatus status,
    Instant createdAt,
    Instant updatedAt,
    ClothingCategory category,
    String imageUrl
) {
}
