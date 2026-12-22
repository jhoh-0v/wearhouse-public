package modules.closet.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class DefaultClothingAnalysisPipelineTest {

    private final DefaultClothingAnalysisPipeline pipeline = new DefaultClothingAnalysisPipeline();

    @Test
    void analyzePreservesRequestedCategoryWhenProvided() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("shirt.jpg", 100, 140, Color.BLACK),
            ClothingCategory.OUTERWEAR,
            ClothingSeason.FALL
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.OUTERWEAR);
        assertThat(result.season()).isEqualTo(ClothingSeason.FALL);
        assertThat(result.color()).isEqualTo("black");
    }

    @Test
    void analyzeInfersCategoryFromFilenameWhenCategoryIsAutomatic() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("여름-캔버스-가방.jpg", 120, 120, Color.BLUE),
            null,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.BAG);
        assertThat(result.season()).isEqualTo(ClothingSeason.SUMMER);
        assertThat(result.color()).isEqualTo("blue");
    }

    @Test
    void analyzeInfersCategoryFromImageShapeWhenFilenameHasNoCue() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("upload.jpg", 100, 180, Color.RED),
            null,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.DRESS);
        assertThat(result.color()).isEqualTo("red");
    }

    @Test
    void analyzeMapsCommercialPaletteColors() throws Exception {
        ClothingAnalysisResult ivoryResult = pipeline.analyze(
            "s3://wearhouse-storage/media/ivory.jpg",
            image("ivory-top.jpg", 120, 120, new Color(250, 247, 224)),
            null,
            null
        );
        ClothingAnalysisResult burgundyResult = pipeline.analyze(
            "s3://wearhouse-storage/media/burgundy.jpg",
            image("burgundy-top.jpg", 120, 120, new Color(150, 30, 42)),
            null,
            null
        );

        assertThat(ivoryResult.color()).isEqualTo("ivory");
        assertThat(burgundyResult.color()).isEqualTo("burgundy");
    }

    @Test
    void analyzeIgnoresPlainBackgroundWhenInferringDominantColor() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/red-center.jpg",
            imageWithCenterBlock("red-shirt.jpg", 120, 120, Color.WHITE, Color.RED),
            null,
            null
        );

        assertThat(result.color()).isEqualTo("red");
    }

    @Test
    void analyzeStoresMultipleDominantColorsAsCommaSeparatedPaletteValues() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/red-blue.jpg",
            imageWithTwoColorBlocks("red-blue-shirt.png", 140, 120, Color.WHITE, Color.RED, Color.BLUE),
            null,
            null
        );

        assertThat(result.color().split(",")).contains("red", "blue");
    }

    @Test
    void analyzeInfersFormalStyleTagsFromFilename() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/interview-blazer.jpg",
            image("interview-blazer.jpg", 120, 140, Color.BLACK),
            null,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.OUTERWEAR);
        assertThat(result.styleTags()).contains("business", "formal", "classic");
    }

    @Test
    void analyzeInfersBootsAsCategoryWithoutAddingBootsStyleTag() throws Exception {
        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/black-boots.jpg",
            image("black-boots.jpg", 120, 120, Color.BLACK),
            null,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.BOOTS);
        assertThat(result.styleTags()).doesNotContain("boots", "boot", "부츠");
    }

    private MockMultipartFile image(String filename, int width, int height, Color color) throws Exception {
        BufferedImage bufferedImage = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = bufferedImage.createGraphics();
        try {
            graphics.setColor(color);
            graphics.fillRect(0, 0, width, height);
        } finally {
            graphics.dispose();
        }

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(bufferedImage, "jpg", output);
        return new MockMultipartFile("image", filename, "image/jpeg", output.toByteArray());
    }

    private MockMultipartFile imageWithTwoColorBlocks(
        String filename,
        int width,
        int height,
        Color background,
        Color left,
        Color right
    ) throws Exception {
        BufferedImage bufferedImage = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = bufferedImage.createGraphics();
        try {
            graphics.setColor(background);
            graphics.fillRect(0, 0, width, height);
            graphics.setColor(left);
            graphics.fillRect(width / 8, height / 4, width / 3, height / 2);
            graphics.setColor(right);
            graphics.fillRect(width / 2, height / 4, width / 3, height / 2);
        } finally {
            graphics.dispose();
        }

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(bufferedImage, "png", output);
        return new MockMultipartFile("image", filename, "image/png", output.toByteArray());
    }

    private MockMultipartFile imageWithCenterBlock(
        String filename,
        int width,
        int height,
        Color background,
        Color center
    ) throws Exception {
        BufferedImage bufferedImage = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = bufferedImage.createGraphics();
        try {
            graphics.setColor(background);
            graphics.fillRect(0, 0, width, height);
            graphics.setColor(center);
            graphics.fillRect(width / 4, height / 4, width / 2, height / 2);
        } finally {
            graphics.dispose();
        }

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(bufferedImage, "jpg", output);
        return new MockMultipartFile("image", filename, "image/jpeg", output.toByteArray());
    }
}
