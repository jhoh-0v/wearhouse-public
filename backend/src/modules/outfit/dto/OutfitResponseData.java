package modules.outfit.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record OutfitResponseData(
    UUID id,
    UUID userId,
    String name,
    String description,
    List<UUID> clothingItemIds,
    UUID previewMediaAssetId,
    Instant createdAt,
    Instant updatedAt
) {
}
