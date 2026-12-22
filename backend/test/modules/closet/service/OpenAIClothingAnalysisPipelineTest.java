package modules.closet.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.ClothingAnalysisProperties;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OpenAIClothingAnalysisPipelineTest {

    private static final String BASE_URL = "https://api.openai.com/v1";

    private MockRestServiceServer server;
    private OpenAIClothingAnalysisPipeline pipeline;

    @BeforeEach
    void setUp() {
        ClothingAnalysisProperties properties = new ClothingAnalysisProperties();
        properties.setProvider("openai");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getOpenai().setApiKey("test-api-key");
        properties.getOpenai().setModel("gpt-4.1-mini");
        properties.getOpenai().setBaseUrl(BASE_URL);

        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl(BASE_URL)
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer test-api-key");
        server = MockRestServiceServer.bindTo(restClientBuilder).build();

        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE);

        pipeline = new OpenAIClothingAnalysisPipeline(restClientBuilder.build(), properties, objectMapper);
    }

    @Test
    void analyzeMapsStructuredVisionResponse() throws Exception {
        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-api-key"))
            .andExpect(content().string(containsString("\"image_url\"")))
            .andExpect(content().string(containsString("data:image/jpeg;base64,")))
            .andExpect(content().string(containsString("sleeveless, cropped, buttoned")))
            .andExpect(content().string(containsString("High-heeled ankle booties")))
            .andRespond(withSuccess(
                """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"category\\":\\"boots\\",\\"color\\":\\"black,brown\\",\\"season\\":\\"winter\\",\\"style_tags\\":[\\"classic\\",\\"outdoor\\"],\\"brand\\":null}"
                      }
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("actual_001.jpg", 320, 420, Color.BLACK),
            null,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.BOOTS);
        assertThat(result.color()).isEqualTo("black,brown");
        assertThat(result.season()).isEqualTo(ClothingSeason.WINTER);
        assertThat(result.styleTags()).containsExactly("classic", "outdoor");
        assertThat(result.material()).isNull();
        assertThat(result.pattern()).isNull();
    }

    @Test
    void analyzePreservesRequestedCategoryAndSeasonOverModelOutput() throws Exception {
        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andRespond(withSuccess(
                """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"category\\":\\"top\\",\\"color\\":\\"navy\\",\\"season\\":\\"summer\\",\\"style_tags\\":[\\"casual\\"],\\"brand\\":null}"
                      }
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        ClothingAnalysisResult result = pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("actual_002.jpg", 320, 420, Color.BLUE),
            ClothingCategory.BOTTOM,
            null
        );

        assertThat(result.category()).isEqualTo(ClothingCategory.BOTTOM);
        assertThat(result.color()).isEqualTo("navy");
        assertThat(result.season()).isEqualTo(ClothingSeason.SUMMER);
    }

    @Test
    void analyzeMapsProviderErrorToServiceUnavailable() throws Exception {
        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"rate limit\"}}"));

        assertThatThrownBy(() -> pipeline.analyze(
            "s3://wearhouse-storage/media/item.jpg",
            image("actual_003.jpg", 320, 420, Color.BLACK),
            null,
            null
        ))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("SERVICE_UNAVAILABLE");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            });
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
}
