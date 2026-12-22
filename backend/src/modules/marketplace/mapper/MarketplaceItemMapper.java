package modules.marketplace.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.marketplace.dto.CreateMarketplaceItemRequest;
import modules.marketplace.dto.UpdateMarketplaceItemRequest;
import modules.marketplace.dto.MarketplaceItemResponseData;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.marketplace.entity.MarketplaceStatus;
import org.springframework.stereotype.Component;

@Component
public class MarketplaceItemMapper {

    public MarketplaceItemEntity toNewEntity(
        UUID authenticatedUserId,
        CreateMarketplaceItemRequest request,
        Instant now
    ) {
        MarketplaceItemEntity entity = new MarketplaceItemEntity();
        entity.setId(UUID.randomUUID());
        entity.setSellerUserId(authenticatedUserId);
        entity.setClothingItemId(request.getClothingItemId());
        entity.setTitle(request.getTitle());
        entity.setDescription(request.getDescription());
        entity.setPrice(request.getPrice());
        entity.setCurrency(request.getCurrency());
        entity.setCondition(request.getCondition());
        entity.setStatus(MarketplaceStatus.DRAFT);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    public void applyUpdates(
        MarketplaceItemEntity entity,
        UpdateMarketplaceItemRequest request,
        Instant now
    ) {
        if (request.getTitle() != null) {
            entity.setTitle(request.getTitle());
        }
        if (request.getDescription() != null) {
            entity.setDescription(request.getDescription());
        }
        if (request.getPrice() != null) {
            entity.setPrice(request.getPrice());
        }
        if (request.getCondition() != null) {
            entity.setCondition(request.getCondition());
        }
        if (request.getStatus() != null) {
            entity.setStatus(request.getStatus());
        }
        entity.setUpdatedAt(now);
    }

    public MarketplaceItemResponseData toResponse(MarketplaceItemEntity entity) {
        return toResponse(entity, null, null);
    }

    public MarketplaceItemResponseData toResponse(
        MarketplaceItemEntity entity,
        ClothingCategory category,
        String imageUrl
    ) {
        return new MarketplaceItemResponseData(
            entity.getId(),
            entity.getSellerUserId(),
            entity.getClothingItemId(),
            entity.getTitle(),
            entity.getDescription(),
            entity.getPrice(),
            entity.getCurrency(),
            entity.getCondition(),
            entity.getStatus(),
            entity.getCreatedAt(),
            entity.getUpdatedAt(),
            category,
            imageUrl
        );
    }
}
