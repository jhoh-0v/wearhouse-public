package modules.chat.dto;

import java.time.Instant;
import java.util.UUID;

public record MessageResponseData(
    UUID id,
    UUID chatRoomId,
    UUID senderId,
    String content,
    Instant createdAt
) {
}
