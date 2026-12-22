package modules.media.dto;

import java.time.Instant;
import java.util.UUID;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;

public record MediaAssetResponseData(
    UUID id,
    UUID ownerUserId,
    MediaType mediaType,
    String storageUrl,
    String mimeType,
    Integer width,
    Integer height,
    Instant createdAt,
    MediaStatus status
) {
}
