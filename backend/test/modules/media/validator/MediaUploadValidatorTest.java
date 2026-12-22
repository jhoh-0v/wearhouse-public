package modules.media.validator;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class MediaUploadValidatorTest {

    private final MediaUploadValidator validator = new MediaUploadValidator();

    @Test
    void rejectsNonImageBytesDuringDeepValidation() {
        assertThatThrownBy(() -> validator.validateDecodedImage("image/jpeg", "not-an-image".getBytes()))
            .isInstanceOf(com.wearhouse.backend.config.ApiException.class)
            .hasMessageContaining("Request payload is invalid.");
    }

    @Test
    void rejectsWebpHeaderWithoutDecodableImage() {
        byte[] fakeWebp = new byte[] {
            'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'
        };

        assertThatThrownBy(() -> validator.validateDecodedImage("image/webp", fakeWebp))
            .isInstanceOf(com.wearhouse.backend.config.ApiException.class)
            .hasMessageContaining("Request payload is invalid.");
    }

    @Test
    void rejectsImagesOverDimensionLimit() throws Exception {
        BufferedImage image = new BufferedImage(4001, 1, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.BLACK.getRGB());

        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        ImageIO.write(image, "png", outputStream);

        assertThatThrownBy(() -> validator.validateDecodedImage("image/png", outputStream.toByteArray()))
            .isInstanceOf(com.wearhouse.backend.config.ApiException.class)
            .hasMessageContaining("Request payload is invalid.");
    }
}
