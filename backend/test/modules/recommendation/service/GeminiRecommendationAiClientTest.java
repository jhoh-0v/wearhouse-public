package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.RecommendationAiProperties;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GeminiRecommendationAiClientTest {

    private static final String BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

    private MockRestServiceServer server;
    private GeminiRecommendationAiClient client;

    @BeforeEach
    void setUp() {
        RecommendationAiProperties properties = new RecommendationAiProperties();
        properties.setProvider("gemini");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getGemini().setApiKey("test-gemini-key");
        properties.getGemini().setModel("gemini-2.0-flash");
        properties.getGemini().setBaseUrl(BASE_URL);

        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl(BASE_URL)
            .defaultHeader("x-goog-api-key", "test-gemini-key");
        server = MockRestServiceServer.bindTo(restClientBuilder).build();

        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE);

        client = new GeminiRecommendationAiClient(restClientBuilder.build(), properties, objectMapper);
    }

    @Test
    void generateMapsGeminiResponseToIntermediateOutput() {
        UUID firstItemId = UUID.randomUUID();
        UUID secondItemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/models/gemini-2.0-flash:generateContent"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("x-goog-api-key", "test-gemini-key"))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "text": "{\\"recommended_item_ids\\":[\\"%s\\",\\"%s\\"],\\"rationale\\":\\"Balanced casual outfit\\",\\"confidence_score\\":0.78}"
                          }
                        ]
                      }
                    }
                  ]
                }
                """.formatted(firstItemId, secondItemId),
                MediaType.APPLICATION_JSON
            ));

        IntermediateRecommendationOutput output = client.generate(sampleInput(firstItemId, secondItemId));

        assertThat(output.topItemId()).isEqualTo(firstItemId);
        assertThat(output.bottomItemId()).isEqualTo(secondItemId);
        assertThat(output.outerItemId()).isNull();
        assertThat(output.shoesItemId()).isNull();
        assertThat(output.rationale()).isEqualTo("Balanced casual outfit");
        assertThat(output.confidenceScore()).isEqualTo(0.78d);
    }

    @Test
    void generateRejectsMalformedGeminiResponse() {
        UUID firstItemId = UUID.randomUUID();
        UUID secondItemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/models/gemini-2.0-flash:generateContent"))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "text": "{\\"rationale\\":\\"Missing ids\\",\\"confidence_score\\":0.78}"
                          }
                        ]
                      }
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        assertThatThrownBy(() -> client.generate(sampleInput(firstItemId, secondItemId)))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("RECOMMENDATION_GENERATION_FAILED");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
            });
    }

    private RecommendationGenerationInput sampleInput(UUID firstItemId, UUID secondItemId) {
        return new RecommendationGenerationInput(
            "work",
            "cool",
            18.0d,
            "minimal",
            List.of(),
            List.of(
                new RecommendationGenerationInput.CandidateItem(
                    firstItemId,
                    "Black minimal shirt",
                    ClothingCategory.TOP,
                    "black",
                    "cotton",
                    "solid",
                    ClothingSeason.ALL_SEASON,
                    List.of("minimal"),
                    "WearHouse"
                ),
                new RecommendationGenerationInput.CandidateItem(
                    secondItemId,
                    "Beige wool slacks",
                    ClothingCategory.BOTTOM,
                    "beige",
                    "wool",
                    "solid",
                    ClothingSeason.FALL,
                    List.of("workwear"),
                    "WearHouse"
                )
            ),
            null,
            List.of(firstItemId),
            List.of(),
            List.of()
        );
    }
}
