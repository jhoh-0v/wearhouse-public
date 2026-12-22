package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.virtualtryon.service.VirtualTryOnGenerationInput.MannequinPreset;
import org.junit.jupiter.api.Test;

class DefaultVirtualTryOnGenerationPipelineTest {

    @Test
    void generateBuildsInputAndDelegatesToClient() {
        CapturingVirtualTryOnGenerationClient client = new CapturingVirtualTryOnGenerationClient();
        DefaultVirtualTryOnGenerationPipeline pipeline = new DefaultVirtualTryOnGenerationPipeline(client);

        ClothingItemReferenceEntity clothingItem = new ClothingItemReferenceEntity();
        UUID clothingItemId = UUID.randomUUID();
        clothingItem.setId(clothingItemId);
        clothingItem.setImageUrl("https://example.com/item.jpg");
        clothingItem.setTitle("Black ankle boots");
        clothingItem.setCategory(ClothingCategory.TOP);
        clothingItem.setColor("black");
        clothingItem.setMaterial("cotton");
        clothingItem.setPattern("solid");
        clothingItem.setSeason(ClothingSeason.SPRING);
        clothingItem.setStyleTags(new String[] { "casual" });
        clothingItem.setBrand("WearHouse");

        OutfitReferenceEntity outfit = new OutfitReferenceEntity();
        UUID sourceItemId = UUID.randomUUID();
        outfit.setClothingItemIds(new UUID[] { sourceItemId });

        GeneratedPreviewResult expected = new GeneratedPreviewResult(
            new byte[] { 1, 2, 3 },
            "image/jpeg",
            List.of(clothingItemId)
        );
        client.nextResult = expected;
        MannequinPreset mannequinPreset = new MannequinPreset("male_average_average", "Use a male average mannequin.");

        GeneratedPreviewResult actual = pipeline.generate(List.of(clothingItem), outfit, mannequinPreset);

        assertThat(actual).isEqualTo(expected);
        assertThat(client.capturedInput).isEqualTo(new VirtualTryOnGenerationInput(
            List.of(new VirtualTryOnGenerationInput.ClothingItem(
                clothingItemId,
                "https://example.com/item.jpg",
                "Black ankle boots",
                ClothingCategory.TOP,
                "black",
                "cotton",
                "solid",
                ClothingSeason.SPRING,
                List.of("casual"),
                "WearHouse"
            )),
            List.of(sourceItemId),
            mannequinPreset
        ));
    }

    private static class CapturingVirtualTryOnGenerationClient implements VirtualTryOnGenerationClient {

        private GeneratedPreviewResult nextResult;
        private VirtualTryOnGenerationInput capturedInput;

        @Override
        public GeneratedPreviewResult generate(VirtualTryOnGenerationInput input) {
            this.capturedInput = input;
            return nextResult;
        }
    }
}
