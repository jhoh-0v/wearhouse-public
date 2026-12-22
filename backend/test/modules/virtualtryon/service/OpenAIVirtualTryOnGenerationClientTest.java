package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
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
import org.springframework.web.client.ResourceAccessException;

class OpenAIVirtualTryOnGenerationClientTest {

    private static final String BASE_URL = "https://api.openai.com/v1";
    private static final String IMAGE_DATA_URL = "data:image/jpeg;base64,aW1hZ2U=";

    private MockRestServiceServer server;
    private OpenAIVirtualTryOnGenerationClient client;

    @BeforeEach
    void setUp() {
        VirtualTryOnGenerationProperties properties = new VirtualTryOnGenerationProperties();
        properties.setProvider("openai");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getOpenai().setApiKey("test-openai-key");
        properties.getOpenai().setModel("gpt-image-1");
        properties.getOpenai().setBaseUrl(BASE_URL);
        properties.getOpenai().setSize("1024x1536");
        properties.getOpenai().setQuality("low");
        properties.getOpenai().setOutputFormat("jpeg");
        properties.getReplicate().setMannequinImageUrl(IMAGE_DATA_URL);

        RestClient.Builder openAiRestClientBuilder = RestClient.builder().baseUrl(BASE_URL)
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer test-openai-key");
        server = MockRestServiceServer.bindTo(openAiRestClientBuilder).build();

        client = new OpenAIVirtualTryOnGenerationClient(
            openAiRestClientBuilder.build(),
            RestClient.builder().build(),
            properties,
            new ObjectMapper(),
            passthroughMediaStorageClient()
        );
    }

    @Test
    void generateMapsOpenAiImageEditResponse() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-openai-key"))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            new VirtualTryOnGenerationInput.MannequinPreset("male_average_average", "Use a male average mannequin.")
        ));

        assertThat(result.content()).isEqualTo("preview".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(result.mimeType()).isEqualTo(MediaType.IMAGE_JPEG_VALUE);
        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }

    @Test
    void generateIncludesBootPreservationInstructionWhenItemIsBoots() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("category=boots"),
                containsString("This garment is boots, not low-cut shoes."),
                containsString("Preserve the visible boot shaft height"),
                containsString("Do not convert these boots into sneakers, loafers, flats")
            )))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId, ClothingCategory.BOOTS)),
            null,
            null
        ));

        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }

    @Test
    void generateUsesBootInstructionWhenShoeTitleIndicatesBoots() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("title=Black ankle boots"),
                containsString("category=shoes"),
                containsString("This garment is boots, not low-cut shoes."),
                containsString("Preserve the visible boot shaft height")
            )))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId, "Black ankle boots", ClothingCategory.SHOES)),
            null,
            null
        ));

        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }


    @Test
    void generateIncludesCategorySpecificReferencePreservationInstructions() {
        UUID outerwearId = UUID.randomUUID();
        UUID shoesId = UUID.randomUUID();
        UUID bagId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("category=outerwear"),
                containsString("Preserve this outerwear item's layer role"),
                containsString("category=shoes"),
                containsString("Preserve the exact footwear type visible in the reference image"),
                containsString("Do not convert sneakers, loafers, dress shoes, heels, flats, or sandals"),
                containsString("category=bag"),
                containsString("Preserve this bag's silhouette")
            )))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(
                clothingItem(outerwearId, ClothingCategory.OUTERWEAR),
                clothingItem(shoesId, ClothingCategory.SHOES),
                clothingItem(bagId, ClothingCategory.BAG)
            ),
            null,
            null
        ));

        assertThat(result.renderedClothingItemIds()).containsExactly(outerwearId, shoesId, bagId);
    }

    @Test
    void generateIncludesPersonWornReferenceIsolationInstructions() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("Some garment reference images may be person-worn photos or imperfect closet crops."),
                containsString("Treat each reference as an item-level garment reference only"),
                containsString("ignore the reference person's body, face, skin"),
                containsString("Transfer only the selected garment's visible color, pattern, material, silhouette")
            )))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId, ClothingCategory.TOP)),
            null,
            null
        ));

        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }

    @Test
    void generateRetriesTransientProviderFailureOnce() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(request -> {
                throw new ResourceAccessException("timeout");
            });
        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            null
        ));

        assertThat(result.content()).isEqualTo("preview".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }

    @Test
    void generateRetriesTransientProviderHttpErrorOnce() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"try again shortly\"}}"));
        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            null
        ));

        assertThat(result.content()).isEqualTo("preview".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
    }

    @Test
    void generateMapsProviderErrorToServiceUnavailable() {
        UUID itemId = UUID.randomUUID();

        for (int attempt = 0; attempt < 2; attempt++) {
            server.expect(requestTo(BASE_URL + "/images/edits"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":{\"message\":\"rate limit\"}}"));
        }

        assertThatThrownBy(() -> client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            null
        )))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("SERVICE_UNAVAILABLE");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            });
    }

    @Test
    void generateSkipsUnavailableOptionalMannequinImage() {
        VirtualTryOnGenerationProperties properties = properties("https://cdn.example.com/missing-mannequin.jpg");
        RestClient.Builder openAiRestClientBuilder = RestClient.builder().baseUrl(BASE_URL)
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer test-openai-key");
        MockRestServiceServer openAiServer = MockRestServiceServer.bindTo(openAiRestClientBuilder).build();
        RestClient.Builder downloadRestClientBuilder = RestClient.builder();
        MockRestServiceServer downloadServer = MockRestServiceServer.bindTo(downloadRestClientBuilder).build();
        OpenAIVirtualTryOnGenerationClient nextClient = new OpenAIVirtualTryOnGenerationClient(
            openAiRestClientBuilder.build(),
            downloadRestClientBuilder.build(),
            properties,
            new ObjectMapper(),
            passthroughMediaStorageClient()
        );
        UUID itemId = UUID.randomUUID();

        downloadServer.expect(requestTo("https://cdn.example.com/missing-mannequin.jpg"))
            .andRespond(withStatus(HttpStatus.NOT_FOUND));
        openAiServer.expect(requestTo(BASE_URL + "/images/edits"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withSuccess(
                """
                {
                  "created": 1710000000,
                  "output_format": "jpeg",
                  "data": [
                    {
                      "b64_json": "cHJldmlldw=="
                    }
                  ]
                }
                """,
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = nextClient.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            null
        ));

        assertThat(result.content()).isEqualTo("preview".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(result.renderedClothingItemIds()).containsExactly(itemId);
        downloadServer.verify();
        openAiServer.verify();
    }

    @Test
    void generateMapsProviderInputErrorToMediaProcessingFailed() {
        UUID itemId = UUID.randomUUID();

        server.expect(requestTo(BASE_URL + "/images/edits"))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"invalid image\"}}"));

        assertThatThrownBy(() -> client.generate(new VirtualTryOnGenerationInput(
            List.of(clothingItem(itemId)),
            null,
            null
        )))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("MEDIA_PROCESSING_FAILED");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
            });
    }

    private VirtualTryOnGenerationInput.ClothingItem clothingItem(UUID id) {
        return clothingItem(id, ClothingCategory.TOP);
    }

    private VirtualTryOnGenerationInput.ClothingItem clothingItem(UUID id, ClothingCategory category) {
        return clothingItem(id, null, category);
    }

    private VirtualTryOnGenerationInput.ClothingItem clothingItem(UUID id, String title, ClothingCategory category) {
        return new VirtualTryOnGenerationInput.ClothingItem(
            id,
            IMAGE_DATA_URL,
            title,
            category,
            "black",
            "cotton",
            "solid",
            ClothingSeason.ALL_SEASON,
            List.of("minimal"),
            "WearHouse"
        );
    }

    private VirtualTryOnGenerationProperties properties(String mannequinImageUrl) {
        VirtualTryOnGenerationProperties properties = new VirtualTryOnGenerationProperties();
        properties.setProvider("openai");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getOpenai().setApiKey("test-openai-key");
        properties.getOpenai().setModel("gpt-image-1");
        properties.getOpenai().setBaseUrl(BASE_URL);
        properties.getOpenai().setSize("1024x1536");
        properties.getOpenai().setQuality("low");
        properties.getOpenai().setOutputFormat("jpeg");
        properties.getReplicate().setMannequinImageUrl(mannequinImageUrl);
        return properties;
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
