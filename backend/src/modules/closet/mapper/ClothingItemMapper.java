package modules.closet.mapper;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import modules.closet.dto.ClothingItemResponseData;
import modules.closet.dto.CreateClothingItemRequest;
import modules.closet.dto.UpdateClothingItemRequest;
import modules.closet.entity.ClothingItemEntity;
import org.springframework.stereotype.Component;

@Component
public class ClothingItemMapper {

    public ClothingItemEntity toNewEntity(UUID authenticatedUserId, CreateClothingItemRequest request, Instant now) {
        ClothingItemEntity entity = new ClothingItemEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(authenticatedUserId);
        entity.setTitle(normalizeNullableText(request.getTitle()));
        entity.setImageUrl(request.getImageUrl());
        entity.setCategory(request.getCategory());
        entity.setColor(request.getColor());
        entity.setMaterial(request.getMaterial());
        entity.setPattern(request.getPattern());
        entity.setSeason(request.getSeason());
        entity.setStyleTags(request.getStyleTags().toArray(String[]::new));
        entity.setBrand(request.getBrand());
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    public void applyUpdates(ClothingItemEntity entity, UpdateClothingItemRequest request, Instant now) {
        if (request.getTitle() != null) {
            entity.setTitle(normalizeNullableText(request.getTitle()));
        }
        if (request.getCategory() != null) {
            entity.setCategory(request.getCategory());
        }
        if (request.getColor() != null) {
            entity.setColor(request.getColor());
        }
        if (request.getMaterial() != null) {
            entity.setMaterial(request.getMaterial());
        }
        if (request.getPattern() != null) {
            entity.setPattern(request.getPattern());
        }
        if (request.getSeason() != null) {
            entity.setSeason(request.getSeason());
        }
        if (request.getStyleTags() != null) {
            entity.setStyleTags(request.getStyleTags().toArray(String[]::new));
        }
        if (request.getBrand() != null) {
            entity.setBrand(request.getBrand());
        }
        entity.setUpdatedAt(now);
    }

    public ClothingItemResponseData toResponse(ClothingItemEntity entity) {
        return toResponse(entity, entity.getImageUrl());
    }

    public ClothingItemResponseData toResponse(ClothingItemEntity entity, String imageUrl) {
        return new ClothingItemResponseData(
            entity.getId(),
            entity.getUserId(),
            entity.getTitle(),
            imageUrl,
            entity.getCategory(),
            entity.getColor(),
            entity.getMaterial(),
            entity.getPattern(),
            entity.getSeason(),
            toList(entity.getStyleTags()),
            entity.getBrand(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }

    private List<String> toList(String[] values) {
        return values == null ? null : Arrays.asList(values);
    }

    private String normalizeNullableText(String value) {
        if (value == null) {
            return null;
        }

        String normalized = value.trim();
        return normalized.isEmpty() ? null : normalized;
    }
}
