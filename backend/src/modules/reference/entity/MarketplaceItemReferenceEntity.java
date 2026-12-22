package modules.reference.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceStatus;
import modules.marketplace.entity.MarketplaceStatusConverter;

@Entity
@Table(name = "marketplace_items")
public class MarketplaceItemReferenceEntity {

    @Id
    private UUID id;

    @Column(name = "seller_user_id", nullable = false)
    private UUID sellerUserId;

    @Column(name = "clothing_item_id", nullable = false)
    private UUID clothingItemId;

    @Convert(converter = MarketplaceStatusConverter.class)
    @Column(name = "status", nullable = false)
    private MarketplaceStatus status;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getSellerUserId() {
        return sellerUserId;
    }

    public void setSellerUserId(UUID sellerUserId) {
        this.sellerUserId = sellerUserId;
    }

    public UUID getClothingItemId() {
        return clothingItemId;
    }

    public void setClothingItemId(UUID clothingItemId) {
        this.clothingItemId = clothingItemId;
    }

    public MarketplaceStatus getStatus() {
        return status;
    }

    public void setStatus(MarketplaceStatus status) {
        this.status = status;
    }
}
