package modules.virtualtryon.dto;

import java.util.List;
import java.util.UUID;

public class CreatePreviewRequest {

    private List<UUID> clothingItemIds;
    private UUID marketplaceItemId;

    private UUID sourceOutfitId;

    public List<UUID> getClothingItemIds() {
        return clothingItemIds;
    }

    public void setClothingItemIds(List<UUID> clothingItemIds) {
        this.clothingItemIds = clothingItemIds;
    }

    public UUID getMarketplaceItemId() {
        return marketplaceItemId;
    }

    public void setMarketplaceItemId(UUID marketplaceItemId) {
        this.marketplaceItemId = marketplaceItemId;
    }

    public UUID getSourceOutfitId() {
        return sourceOutfitId;
    }

    public void setSourceOutfitId(UUID sourceOutfitId) {
        this.sourceOutfitId = sourceOutfitId;
    }
}
