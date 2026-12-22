package modules.virtualtryon.service;

import java.util.Arrays;
import java.util.List;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.virtualtryon.service.VirtualTryOnGenerationInput.MannequinPreset;
import org.springframework.stereotype.Service;

@Service
public class DefaultVirtualTryOnGenerationPipeline implements VirtualTryOnGenerationPipeline {

    private final VirtualTryOnGenerationClient virtualTryOnGenerationClient;

    public DefaultVirtualTryOnGenerationPipeline(VirtualTryOnGenerationClient virtualTryOnGenerationClient) {
        this.virtualTryOnGenerationClient = virtualTryOnGenerationClient;
    }

    @Override
    public GeneratedPreviewResult generate(
        List<ClothingItemReferenceEntity> clothingItems,
        OutfitReferenceEntity sourceOutfit,
        MannequinPreset mannequinPreset
    ) {
        VirtualTryOnGenerationInput input = new VirtualTryOnGenerationInput(
            clothingItems.stream()
                .map(this::toInputClothingItem)
                .toList(),
            sourceOutfit == null || sourceOutfit.getClothingItemIds() == null
                ? null
                : Arrays.asList(sourceOutfit.getClothingItemIds()),
            mannequinPreset
        );

        return virtualTryOnGenerationClient.generate(input);
    }

    private VirtualTryOnGenerationInput.ClothingItem toInputClothingItem(ClothingItemReferenceEntity clothingItem) {
        return new VirtualTryOnGenerationInput.ClothingItem(
            clothingItem.getId(),
            clothingItem.getImageUrl(),
            clothingItem.getTitle(),
            clothingItem.getCategory(),
            clothingItem.getColor(),
            clothingItem.getMaterial(),
            clothingItem.getPattern(),
            clothingItem.getSeason(),
            clothingItem.getStyleTags() == null ? List.of() : Arrays.asList(clothingItem.getStyleTags()),
            clothingItem.getBrand()
        );
    }
}
