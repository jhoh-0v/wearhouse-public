package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OpenAIRecommendationAiClientTest {

    private static final String BASE_URL = "https://api.openai.com/v1";

    private MockRestServiceServer server;
    private OpenAIRecommendationAiClient client;

    @BeforeEach
    void setUp() {
        RecommendationAiProperties properties = new RecommendationAiProperties();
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

        client = new OpenAIRecommendationAiClient(restClientBuilder.build(), properties, objectMapper);
    }

    @Test
    void generateMapsStructuredOpenAiResponse() {
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-api-key"))
            .andRespond(withSuccess(
                """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"recommended_item_ids\\":[\\"%s\\",\\"%s\\"],\\"rationale\\":\\"Balanced casual outfit\\",\\"confidence_score\\":0.82}"
                      }
                    }
                  ]
                }
                """.formatted(topItemId, bottomItemId),
                MediaType.APPLICATION_JSON
            ));

        IntermediateRecommendationOutput output = client.generate(sampleInput(topItemId, bottomItemId));

        assertThat(output.topItemId()).isEqualTo(topItemId);
        assertThat(output.bottomItemId()).isEqualTo(bottomItemId);
        assertThat(output.outerItemId()).isNull();
        assertThat(output.shoesItemId()).isNull();
        assertThat(output.rationale()).isEqualTo("Balanced casual outfit");
        assertThat(output.confidenceScore()).isEqualTo(0.82d);
        assertThat(output.recommendedItemIds()).containsExactly(topItemId, bottomItemId);
    }

    @Test
    void generateRejectsMalformedStructuredOutput() {
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andRespond(withSuccess(
                """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"recommended_item_ids\\":[\\"%s\\",\\"%s\\"]}"
                      }
                    }
                  ]
                }
                """.formatted(topItemId, bottomItemId),
                MediaType.APPLICATION_JSON
            ));

        assertThatThrownBy(() -> client.generate(sampleInput(topItemId, bottomItemId)))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("RECOMMENDATION_GENERATION_FAILED");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
            });
    }

    @Test
    void generateMapsProviderRateLimitToServiceUnavailable() {
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/chat/completions"))
            .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"rate limit\"}}"));

        assertThatThrownBy(() -> client.generate(sampleInput(topItemId, bottomItemId)))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("SERVICE_UNAVAILABLE");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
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
