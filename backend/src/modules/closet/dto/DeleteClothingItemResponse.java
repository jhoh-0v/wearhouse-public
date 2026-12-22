package modules.closet.dto;

import java.util.UUID;

public record DeleteClothingItemResponse(
    boolean deleted,
    UUID id
) {
}
