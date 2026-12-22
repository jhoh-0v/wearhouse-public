package modules.chat.dto;

import java.time.Instant;
import java.util.UUID;

public record ChatRoomResponseData(
    UUID id,
    UUID marketplaceItemId,
    UUID buyerId,
    UUID sellerId,
    Instant createdAt,
    Instant updatedAt
) {
}
