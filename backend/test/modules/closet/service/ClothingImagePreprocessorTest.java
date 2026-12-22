package modules.closet.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

class ClothingImagePreprocessorTest {

    private final ClothingImagePreprocessor preprocessor = new ClothingImagePreprocessor();

    @Test
    void preprocessRemovesPhoneCaptureChromeAroundGarment() throws Exception {
        MultipartFile original = multipartImage(phoneCaptureWithGarment());

        MultipartFile processed = preprocessor.preprocess(original);

        BufferedImage processedImage = ImageIO.read(new ByteArrayInputStream(processed.getBytes()));
        assertThat(processed.getContentType()).isEqualTo(MediaType.IMAGE_JPEG_VALUE);
        assertThat(processedImage.getWidth()).isLessThan(300);
        assertThat(processedImage.getHeight()).isLessThan(500);

        Color center = new Color(processedImage.getRGB(processedImage.getWidth() / 2, processedImage.getHeight() / 2));
        assertThat(center.getBlue()).isGreaterThan(center.getRed());
        assertThat(center.getBlue()).isGreaterThan(center.getGreen());
    }

    @Test
    void preprocessReturnsOriginalWhenImageCannotBeDecoded() {
        MockMultipartFile original = new MockMultipartFile(
            "image",
            "broken.png",
            MediaType.IMAGE_PNG_VALUE,
            new byte[] {1, 2, 3}
        );

        MultipartFile processed = preprocessor.preprocess(original);

        assertThat(processed).isSameAs(original);
    }

    private BufferedImage phoneCaptureWithGarment() {
        BufferedImage image = new BufferedImage(400, 900, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, 400, 80);
            graphics.setColor(Color.BLACK);
            graphics.fillRect(0, 80, 400, 170);
            graphics.setColor(new Color(238, 240, 241));
            graphics.fillRect(0, 250, 400, 600);
            graphics.setColor(Color.BLACK);
            graphics.fillRect(0, 850, 400, 50);
            graphics.setColor(new Color(40, 120, 220));
            graphics.fillRect(130, 360, 140, 240);
        } finally {
            graphics.dispose();
        }
        return image;
    }

    private MultipartFile multipartImage(BufferedImage image) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);
        return new MockMultipartFile(
            "image",
            "capture.png",
            MediaType.IMAGE_PNG_VALUE,
            output.toByteArray()
        );
    }
}
