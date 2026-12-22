package modules.outfit.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

public class CreateOutfitRequest {

    private String name;
    private String description;

    @NotNull
    private List<UUID> clothingItemIds;

    private UUID previewMediaAssetId;

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public List<UUID> getClothingItemIds() {
        return clothingItemIds;
    }

    public void setClothingItemIds(List<UUID> clothingItemIds) {
        this.clothingItemIds = clothingItemIds;
    }

    public UUID getPreviewMediaAssetId() {
        return previewMediaAssetId;
    }

    public void setPreviewMediaAssetId(UUID previewMediaAssetId) {
        this.previewMediaAssetId = previewMediaAssetId;
    }
}
