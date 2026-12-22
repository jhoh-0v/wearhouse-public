package modules.outfit.mapper;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import modules.outfit.dto.CreateOutfitRequest;
import modules.outfit.dto.OutfitResponseData;
import modules.outfit.entity.OutfitEntity;
import org.springframework.stereotype.Component;

@Component
public class OutfitMapper {

    public OutfitEntity toNewEntity(UUID authenticatedUserId, CreateOutfitRequest request, Instant now) {
        OutfitEntity entity = new OutfitEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(authenticatedUserId);
        entity.setName(request.getName());
        entity.setDescription(request.getDescription());
        entity.setClothingItemIds(request.getClothingItemIds().toArray(UUID[]::new));
        entity.setPreviewMediaAssetId(request.getPreviewMediaAssetId());
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    public OutfitResponseData toResponse(OutfitEntity entity) {
        return new OutfitResponseData(
            entity.getId(),
            entity.getUserId(),
            entity.getName(),
            entity.getDescription(),
            Arrays.asList(entity.getClothingItemIds()),
            entity.getPreviewMediaAssetId(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }
}
