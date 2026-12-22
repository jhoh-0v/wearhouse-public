package modules.community.dto;

import java.time.Instant;
import java.util.UUID;

public record CommentResponseData(
    UUID id,
    UUID postId,
    UUID userId,
    String contentText,
    Instant createdAt
) {
}
