package modules.virtualtryon.service;

import java.util.List;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.virtualtryon.service.VirtualTryOnGenerationInput.MannequinPreset;

public interface VirtualTryOnGenerationPipeline {

    GeneratedPreviewResult generate(
        List<ClothingItemReferenceEntity> clothingItems,
        OutfitReferenceEntity sourceOutfit,
        MannequinPreset mannequinPreset
    );
}
