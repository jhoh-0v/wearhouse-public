package modules.virtualtryon.service;

import java.util.List;
import java.util.UUID;

public record GeneratedPreviewResult(
    byte[] content,
    String mimeType,
    List<UUID> renderedClothingItemIds
) {
}
