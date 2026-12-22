package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.junit.jupiter.api.Test;

class LocalVirtualTryOnGenerationClientTest {

    @Test
    void generateReturnsDeterministicLocalPreviewWithoutProviderCall() {
        LocalVirtualTryOnGenerationClient client = new LocalVirtualTryOnGenerationClient();
        UUID firstItemId = UUID.randomUUID();
        UUID secondItemId = UUID.randomUUID();

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(
                new VirtualTryOnGenerationInput.ClothingItem(
                    firstItemId,
                    "https://example.com/first.jpg",
                    ClothingCategory.TOP,
                    "white",
                    "cotton",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                ),
                new VirtualTryOnGenerationInput.ClothingItem(
                    secondItemId,
                    "https://example.com/second.jpg",
                    ClothingCategory.BOTTOM,
                    "black",
                    "denim",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                )
            ),
            List.of(firstItemId, secondItemId),
            null
        ));

        assertThat(result.mimeType()).isEqualTo("image/jpeg");
        assertThat(result.content()).isNotEmpty();
        assertThat(result.renderedClothingItemIds()).containsExactly(firstItemId, secondItemId);
    }

    @Test
    void generateRendersProvidedGarmentImagesIntoCategorySlots() throws Exception {
        LocalVirtualTryOnGenerationClient client = new LocalVirtualTryOnGenerationClient();
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(
                new VirtualTryOnGenerationInput.ClothingItem(
                    topItemId,
                    dataUrl(Color.RED),
                    ClothingCategory.TOP,
                    "red",
                    "cotton",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                ),
                new VirtualTryOnGenerationInput.ClothingItem(
                    bottomItemId,
                    dataUrl(Color.BLUE),
                    ClothingCategory.BOTTOM,
                    "blue",
                    "denim",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                )
            ),
            List.of(topItemId, bottomItemId),
            null
        ));

        BufferedImage image = ImageIO.read(new ByteArrayInputStream(result.content()));
        Color topSlotSample = new Color(image.getRGB(320, 300));
        Color bottomSlotSample = new Color(image.getRGB(320, 600));

        assertThat(topSlotSample.getRed()).isGreaterThan(topSlotSample.getBlue() + 40);
        assertThat(bottomSlotSample.getBlue()).isGreaterThan(bottomSlotSample.getRed() + 40);
    }

    @Test
    void generateUsesTallFootwearSlotWhenShoeTitleIndicatesBoots() throws Exception {
        LocalVirtualTryOnGenerationClient client = new LocalVirtualTryOnGenerationClient();
        UUID bootItemId = UUID.randomUUID();

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(new VirtualTryOnGenerationInput.ClothingItem(
                bootItemId,
                dataUrl(Color.RED),
                "Black ankle boots",
                ClothingCategory.SHOES,
                "black",
                "leather",
                "solid",
                ClothingSeason.WINTER,
                List.of("classic"),
                "WearHouse"
            )),
            null,
            null
        ));

        BufferedImage image = ImageIO.read(new ByteArrayInputStream(result.content()));
        Color upperBootSlotSample = new Color(image.getRGB(320, 705));

        assertThat(upperBootSlotSample.getRed()).isGreaterThan(upperBootSlotSample.getBlue() + 40);
    }

    private String dataUrl(Color color) throws Exception {
        BufferedImage image = new BufferedImage(120, 120, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < image.getHeight(); y++) {
            for (int x = 0; x < image.getWidth(); x++) {
                image.setRGB(x, y, color.getRGB());
            }
        }

        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        ImageIO.write(image, "png", outputStream);
        return "data:image/png;base64," + Base64.getEncoder().encodeToString(outputStream.toByteArray());
    }
}
