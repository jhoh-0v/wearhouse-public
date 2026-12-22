package modules.closet.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;

public record ClothingItemResponseData(
    UUID id,
    UUID userId,
    String title,
    String imageUrl,
    ClothingCategory category,
    String color,
    String material,
    String pattern,
    ClothingSeason season,
    List<String> styleTags,
    String brand,
    Instant createdAt,
    Instant updatedAt
) {
}
