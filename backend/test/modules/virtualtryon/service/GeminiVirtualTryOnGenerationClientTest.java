package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.time.Duration;
import java.util.Base64;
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

class GeminiVirtualTryOnGenerationClientTest {

    private static final String BASE_URL = "https://generativelanguage.googleapis.com";
    private static final String MODEL = "gemini-2.5-flash-image";
    private static final String MANNEQUIN_IMAGE_URL = "https://cdn.example.com/mannequin.jpg";

    private MockRestServiceServer server;
    private GeminiVirtualTryOnGenerationClient client;

    @BeforeEach
    void setUp() {
        VirtualTryOnGenerationProperties properties = new VirtualTryOnGenerationProperties();
        properties.setProvider("gemini");
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getReplicate().setMannequinImageUrl(MANNEQUIN_IMAGE_URL);
        properties.getGemini().setApiKey("test-gemini-key");
        properties.getGemini().setModel(MODEL);
        properties.getGemini().setBaseUrl(BASE_URL);

        RestClient.Builder restClientBuilder = RestClient.builder();
        server = MockRestServiceServer.bindTo(restClientBuilder).ignoreExpectOrder(true).build();

        ObjectMapper objectMapper = new ObjectMapper();
        client = new GeminiVirtualTryOnGenerationClient(
            restClientBuilder
                .baseUrl(BASE_URL)
                .defaultHeader("x-goog-api-key", "test-gemini-key")
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .build(),
            restClientBuilder.build(),
            properties,
            objectMapper,
            passthroughMediaStorageClient()
        );
    }

    @Test
    void generateMapsGeminiImageResponseToGeneratedPreview() {
        UUID topItemId = UUID.randomUUID();
        UUID bottomItemId = UUID.randomUUID();
        byte[] generatedImage = "generated-image".getBytes();

        expectReferenceImageDownloads();
        server.expect(requestTo(BASE_URL + "/v1beta/models/" + MODEL + ":generateContent"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("x-goog-api-key", "test-gemini-key"))
            .andExpect(content().string(allOf(
                containsString("\"responseModalities\":[\"TEXT\",\"IMAGE\"]"),
                containsString("\"Given the model image and garment reference images"),
                containsString("\"Garment reference category=top"),
                containsString("\"Garment reference category=bottom"),
                containsString("For footwear references, preserve the exact footwear type")
            )))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          { "text": "Done" },
                          {
                            "inlineData": {
                              "mimeType": "image/png",
                              "data": "%s"
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
                """.formatted(Base64.getEncoder().encodeToString(generatedImage)),
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(sampleInput(topItemId, bottomItemId));

        assertThat(result.mimeType()).isEqualTo(MediaType.IMAGE_PNG_VALUE);
        assertThat(result.content()).isEqualTo(generatedImage);
        assertThat(result.renderedClothingItemIds()).containsExactly(topItemId, bottomItemId);
    }

    @Test
    void generateRejectsMalformedGeminiResponse() {
        expectReferenceImageDownloads();
        server.expect(requestTo(BASE_URL + "/v1beta/models/" + MODEL + ":generateContent"))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          { "text": "No image output" }
                        ]
                      }
                    }
                  ]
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

    @Test
    void generateIncludesBootPreservationInstructionWhenItemIsBoots() {
        UUID bootItemId = UUID.randomUUID();
        byte[] generatedImage = "generated-image".getBytes();

        server.expect(requestTo(MANNEQUIN_IMAGE_URL))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("mannequin", MediaType.IMAGE_JPEG));
        server.expect(requestTo("https://example.com/boots.jpg"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("boots", MediaType.IMAGE_JPEG));
        server.expect(requestTo(BASE_URL + "/v1beta/models/" + MODEL + ":generateContent"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("\"Garment reference category=boots"),
                containsString("This garment is boots, not low-cut shoes."),
                containsString("Preserve the visible boot shaft height"),
                containsString("Do not convert these boots into sneakers, loafers, flats")
            )))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "inlineData": {
                              "mimeType": "image/png",
                              "data": "%s"
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
                """.formatted(Base64.getEncoder().encodeToString(generatedImage)),
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(new VirtualTryOnGenerationInput.ClothingItem(
                bootItemId,
                "https://example.com/boots.jpg",
                ClothingCategory.BOOTS,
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

        assertThat(result.renderedClothingItemIds()).containsExactly(bootItemId);
    }

    @Test
    void generateUsesBootInstructionWhenShoeTitleIndicatesBoots() {
        UUID bootItemId = UUID.randomUUID();
        byte[] generatedImage = "generated-image".getBytes();

        server.expect(requestTo(MANNEQUIN_IMAGE_URL))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("mannequin", MediaType.IMAGE_JPEG));
        server.expect(requestTo("https://example.com/boots.jpg"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("boots", MediaType.IMAGE_JPEG));
        server.expect(requestTo(BASE_URL + "/v1beta/models/" + MODEL + ":generateContent"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(content().string(allOf(
                containsString("\"Garment reference title=Black ankle boots category=shoes"),
                containsString("This garment is boots, not low-cut shoes."),
                containsString("Preserve the visible boot shaft height")
            )))
            .andRespond(withSuccess(
                """
                {
                  "candidates": [
                    {
                      "content": {
                        "parts": [
                          {
                            "inlineData": {
                              "mimeType": "image/png",
                              "data": "%s"
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
                """.formatted(Base64.getEncoder().encodeToString(generatedImage)),
                MediaType.APPLICATION_JSON
            ));

        GeneratedPreviewResult result = client.generate(new VirtualTryOnGenerationInput(
            List.of(new VirtualTryOnGenerationInput.ClothingItem(
                bootItemId,
                "https://example.com/boots.jpg",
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

        assertThat(result.renderedClothingItemIds()).containsExactly(bootItemId);
    }


    private void expectReferenceImageDownloads() {
        server.expect(requestTo(MANNEQUIN_IMAGE_URL))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("mannequin", MediaType.IMAGE_JPEG));
        server.expect(requestTo("https://example.com/top.jpg"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("top", MediaType.IMAGE_JPEG));
        server.expect(requestTo("https://example.com/bottom.jpg"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("bottom", MediaType.IMAGE_JPEG));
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
