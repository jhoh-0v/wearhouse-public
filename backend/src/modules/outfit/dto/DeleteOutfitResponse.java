package modules.outfit.dto;

import java.util.UUID;

public record DeleteOutfitResponse(
    boolean deleted,
    UUID id
) {
}
