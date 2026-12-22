package modules.media.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.media.dto.MediaAssetResponseData;
import modules.media.entity.MediaAssetEntity;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import org.springframework.stereotype.Component;

@Component
public class MediaAssetMapper {

    public MediaAssetEntity toNewEntity(
        UUID mediaAssetId,
        UUID ownerUserId,
        String storageUrl,
        String mimeType,
        Integer width,
        Integer height,
        Instant createdAt
    ) {
        MediaAssetEntity entity = new MediaAssetEntity();
        entity.setId(mediaAssetId);
        entity.setOwnerUserId(ownerUserId);
        entity.setMediaType(MediaType.image);
        entity.setStorageUrl(storageUrl);
        entity.setMimeType(mimeType);
        entity.setWidth(width);
        entity.setHeight(height);
        entity.setCreatedAt(createdAt);
        entity.setStatus(MediaStatus.active);
        return entity;
    }

    public MediaAssetResponseData toResponse(MediaAssetEntity entity) {
        return new MediaAssetResponseData(
            entity.getId(),
            entity.getOwnerUserId(),
            entity.getMediaType(),
            entity.getStorageUrl(),
            entity.getMimeType(),
            entity.getWidth(),
            entity.getHeight(),
            entity.getCreatedAt(),
            entity.getStatus()
        );
    }

    public MediaAssetResponseData toResponse(MediaAssetEntity entity, String storageUrl) {
        return new MediaAssetResponseData(
            entity.getId(),
            entity.getOwnerUserId(),
            entity.getMediaType(),
            storageUrl,
            entity.getMimeType(),
            entity.getWidth(),
            entity.getHeight(),
            entity.getCreatedAt(),
            entity.getStatus()
        );
    }
}
