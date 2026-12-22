package modules.virtualtryon.service;

import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;

public record VirtualTryOnGenerationInput(
    List<ClothingItem> clothingItems,
    List<UUID> sourceOutfitItemIds,
    MannequinPreset mannequinPreset
) {

    public record ClothingItem(
        UUID id,
        String imageUrl,
        String title,
        ClothingCategory category,
        String color,
        String material,
        String pattern,
        ClothingSeason season,
        List<String> styleTags,
        String brand
    ) {
        public ClothingItem(
            UUID id,
            String imageUrl,
            ClothingCategory category,
            String color,
            String material,
            String pattern,
            ClothingSeason season,
            List<String> styleTags,
            String brand
        ) {
            this(id, imageUrl, null, category, color, material, pattern, season, styleTags, brand);
        }
    }

    public record MannequinPreset(
        String presetKey,
        String description,
        String imageSource
    ) {

        public MannequinPreset(String presetKey, String description) {
            this(presetKey, description, null);
        }
    }
}
