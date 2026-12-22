package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.media.service.MediaStorageClient;
import modules.media.service.MediaStorageNamespace;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class ReplicateVirtualTryOnGenerationClientTest {

    private static final String BASE_URL = "https://api.replicate.com/v1";
    private static final String MODEL = "omnious/vella-1.5";
    private static final String MANNEQUIN_IMAGE_URL = "https://cdn.example.com/mannequin.jpg";
    private static final String OUTPUT_URL = "https://replicate.delivery/output.png";

    private MockRestServiceServer server;
    private ReplicateVirtualTryOnGenerationClient client;

    @BeforeEach
    void setUp() {
        VirtualTryOnGenerationProperties properties = new VirtualTryOnGenerationProperties();
        properties.setProvider("replicate");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getReplicate().setApiToken("test-token");
        properties.getReplicate().setModel(MODEL);
        properties.getReplicate().setMannequinImageUrl(MANNEQUIN_IMAGE_URL);
        properties.getReplicate().setBaseUrl(BASE_URL);

        RestClient.Builder restClientBuilder = RestClient.builder();
        server = MockRestServiceServer.bindTo(restClientBuilder).ignoreExpectOrder(true).build();

        ObjectMapper objectMapper = new ObjectMapper();
        client = new ReplicateVirtualTryOnGenerationClient(
            restClientBuilder
                .baseUrl(BASE_URL)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer test-token")
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .build(),
            restClientBuilder.build(),
            properties,
            objectMapper,
            passthroughMediaStorageClient()
        );
    }

    @Test
    void generateMapsReplicateResponseToGeneratedPreview() {
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();
        byte[] imageBytes = "png-bytes".getBytes();

        server.expect(requestTo(BASE_URL + "/models/omnious/vella-1.5/predictions"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-token"))
            .andExpect(header("Prefer", "wait=5"))
            .andExpect(content().string(allOf(
                containsString("\"model_image\":\"" + MANNEQUIN_IMAGE_URL + "\""),
                containsString("\"top_image\":\"https://example.com/top.jpg\""),
                containsString("\"bottom_image\":\"https://example.com/bottom.jpg\""),
                not(containsString("outer_image")),
                not(containsString("dress_image"))
            )))
            .andRespond(withSuccess(
                """
                {
                  "status": "successful",
                  "output": "%s"
                }
                """.formatted(OUTPUT_URL),
                MediaType.APPLICATION_JSON
            ));

        server.expect(requestTo(OUTPUT_URL))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess(new String(imageBytes), MediaType.IMAGE_PNG));

        GeneratedPreviewResult result = client.generate(sampleInput(topItemId, bottomItemId));

        assertThat(result.mimeType()).isEqualTo(MediaType.IMAGE_PNG_VALUE);
        assertThat(result.content()).isEqualTo(imageBytes);
        assertThat(result.renderedClothingItemIds()).containsExactly(topItemId, bottomItemId);
    }

    @Test
    void generateMapsProviderFailureToServiceUnavailable() {
        server.expect(requestTo(BASE_URL + "/models/omnious/vella-1.5/predictions"))
            .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"detail\":\"quota\"}"));

        assertThatThrownBy(() -> client.generate(sampleInput(UUID.randomUUID(), UUID.randomUUID())))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("SERVICE_UNAVAILABLE");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            });
    }

    @Test
    void generateRejectsMissingOutputUrl() {
        server.expect(requestTo(BASE_URL + "/models/omnious/vella-1.5/predictions"))
            .andRespond(withSuccess(
                """
                {
                  "status": "processing",
                  "output": null
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        assertThatThrownBy(() -> client.generate(sampleInput(UUID.randomUUID(), UUID.randomUUID())))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("MEDIA_PROCESSING_FAILED");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
            });
    }

    private VirtualTryOnGenerationInput sampleInput(UUID topItemId, UUID bottomItemId) {
        return new VirtualTryOnGenerationInput(
            List.of(
                new VirtualTryOnGenerationInput.ClothingItem(
                    topItemId,
                    "https://example.com/top.jpg",
                    ClothingCategory.TOP,
                    "white",
                    "cotton",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                ),
                new VirtualTryOnGenerationInput.ClothingItem(
                    bottomItemId,
                    "https://example.com/bottom.jpg",
                    ClothingCategory.BOTTOM,
                    "black",
                    "denim",
                    "solid",
                    ClothingSeason.SPRING,
                    List.of("casual"),
                    "WearHouse"
                )
            ),
            null,
            null
        );
    }

    private MediaStorageClient passthroughMediaStorageClient() {
        return new MediaStorageClient() {
            @Override
            public StoredObject upload(MediaStorageNamespace namespace, UUID mediaAssetId, String mimeType, byte[] content) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void delete(String stableStorageUrl) {
            }

            @Override
            public String regenerateSignedUrl(String currentStorageUrl) {
                return currentStorageUrl;
            }
        };
    }
}
