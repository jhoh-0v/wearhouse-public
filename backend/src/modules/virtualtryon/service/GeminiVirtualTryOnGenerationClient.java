package modules.virtualtryon.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.net.URI;
import java.net.URLConnection;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import modules.closet.entity.ClothingCategory;
import modules.media.service.MediaStorageClient;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Service
@ConditionalOnProperty(name = "wearhouse.virtual-tryon.generation.provider", havingValue = "gemini")
public class GeminiVirtualTryOnGenerationClient implements VirtualTryOnGenerationClient {

    private static final String GENERATE_CONTENT_PATH = "/v1beta/models/{model}:generateContent";
    private static final List<String> RESPONSE_MODALITIES = List.of("TEXT", "IMAGE");
    private static final int TRANSIENT_ATTEMPTS = 2;
    private static final String BOOT_PRESERVATION_INSTRUCTION = """
        This garment is boots, not low-cut shoes.
        Preserve the visible boot shaft height, ankle or calf coverage, opening shape, heel shape, and sole proportions.
        Do not convert these boots into sneakers, loafers, flats, or any other low-cut footwear.
        """;

    private final RestClient geminiRestClient;
    private final RestClient downloadRestClient;
    private final MediaStorageClient mediaStorageClient;
    private final ObjectMapper objectMapper;
    private final String model;
    private final String mannequinImageUrl;
    private final Duration timeout;

    @Autowired
    public GeminiVirtualTryOnGenerationClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        this(
            createGeminiRestClient(restClientBuilder, properties),
            createDownloadRestClient(restClientBuilder, properties),
            properties,
            objectMapper,
            mediaStorageClient
        );
    }

    GeminiVirtualTryOnGenerationClient(
        RestClient geminiRestClient,
        RestClient downloadRestClient,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        VirtualTryOnGenerationProperties.Gemini gemini = requireGeminiProperties(properties);
        VirtualTryOnGenerationProperties.Replicate replicate = requireReplicateProperties(properties);
        this.geminiRestClient = geminiRestClient;
        this.downloadRestClient = downloadRestClient;
        this.mediaStorageClient = mediaStorageClient;
        this.objectMapper = objectMapper;
        this.model = gemini.getModel();
        this.mannequinImageUrl = replicate.getMannequinImageUrl();
        this.timeout = properties.getTimeout() == null ? Duration.ofSeconds(120) : properties.getTimeout();
    }

    @Override
    public GeneratedPreviewResult generate(VirtualTryOnGenerationInput input) {
        if (input == null || input.clothingItems() == null || input.clothingItems().isEmpty()) {
            throw processingFailed();
        }

        try {
            String responseBody = withTransientRetry(() -> geminiRestClient.post()
                .uri(GENERATE_CONTENT_PATH, model)
                .body(buildRequest(input))
                .retrieve()
                .body(String.class));

            if (!StringUtils.hasText(responseBody)) {
                throw processingFailed();
            }

            GeneratedImage generatedImage = extractGeneratedImage(responseBody);
            return new GeneratedPreviewResult(
                generatedImage.content(),
                generatedImage.mimeType(),
                input.clothingItems().stream().map(VirtualTryOnGenerationInput.ClothingItem::id).toList()
            );
        } catch (ApiException exception) {
            throw exception;
        } catch (RestClientResponseException exception) {
            throw providerUnavailable();
        } catch (RestClientException exception) {
            throw providerUnavailable();
        } catch (JsonProcessingException exception) {
            throw processingFailed();
        }
    }

    private Map<String, Object> buildRequest(VirtualTryOnGenerationInput input) {
        List<Map<String, Object>> parts = new ArrayList<>();
        parts.add(Map.of("text", buildPrompt(input)));
        parts.add(inlineImagePart(loadImage(mannequinImageUrl)));

        for (VirtualTryOnGenerationInput.ClothingItem clothingItem : input.clothingItems()) {
            parts.add(Map.of("text", buildClothingPrompt(clothingItem)));
            parts.add(inlineImagePart(loadImage(clothingItem.imageUrl())));
        }

        return Map.of(
            "contents",
            List.of(Map.of("role", "user", "parts", parts)),
            "generationConfig",
            Map.of("responseModalities", RESPONSE_MODALITIES)
        );
    }

    private String buildPrompt(VirtualTryOnGenerationInput input) {
        StringBuilder prompt = new StringBuilder("""
            Given the model image and garment reference images, generate a single realistic virtual try-on photo.
            Dress the person in the provided clothing items only.
            Maintain body proportions, pose, lighting, skin tone, and scene realism.
            Align garments naturally on the body and do not duplicate garments or invent new clothing.
            Do not add missing outfit pieces. If no bottom garment is provided, avoid showing or styling lower-body clothing.
            If no top garment or dress is provided, avoid showing or styling upper-body clothing.
            For footwear references, preserve the exact footwear type, visible shaft height, sole shape, and coverage.
            Keep generous empty margin above the head and below the feet so the model and garments are not cropped.
            Use a zoomed-out composition with the full visible outfit centered inside the frame.
            Frame the image around only the provided garment categories when needed, while preserving top and bottom padding.
            Return the final result as an image.
            """);

        if (input.sourceOutfitItemIds() != null && !input.sourceOutfitItemIds().isEmpty()) {
            prompt.append(System.lineSeparator())
                .append("Requested source outfit item ids: ")
                .append(input.sourceOutfitItemIds());
        }

        return prompt.toString();
    }

    private String buildClothingPrompt(VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        StringBuilder prompt = new StringBuilder("Garment reference");
        if (StringUtils.hasText(clothingItem.title())) {
            prompt.append(" title=").append(clothingItem.title());
        }
        if (clothingItem.category() != null) {
            prompt.append(" category=").append(clothingItem.category().getApiValue());
        }
        if (StringUtils.hasText(clothingItem.color())) {
            prompt.append(" color=").append(clothingItem.color());
        }
        if (StringUtils.hasText(clothingItem.material())) {
            prompt.append(" material=").append(clothingItem.material());
        }
        if (StringUtils.hasText(clothingItem.pattern())) {
            prompt.append(" pattern=").append(clothingItem.pattern());
        }
        if (clothingItem.styleTags() != null && !clothingItem.styleTags().isEmpty()) {
            prompt.append(" style_tags=").append(clothingItem.styleTags());
        }
        if (StringUtils.hasText(clothingItem.brand())) {
            prompt.append(" brand=").append(clothingItem.brand());
        }
        if (isBootLikeFootwear(clothingItem)) {
            prompt.append(" instruction=\"").append(BOOT_PRESERVATION_INSTRUCTION.strip()).append("\"");
        }
        return prompt.toString();
    }

    private boolean isBootLikeFootwear(VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        if (clothingItem.category() == ClothingCategory.BOOTS) {
            return true;
        }
        if (clothingItem.category() != ClothingCategory.SHOES || !StringUtils.hasText(clothingItem.title())) {
            return false;
        }
        String title = clothingItem.title().trim().toLowerCase(java.util.Locale.ROOT);
        return title.contains("boot")
            || title.contains("부츠")
            || title.contains("워커");
    }

    private Map<String, Object> inlineImagePart(InputImage inputImage) {
        return Map.of(
            "inline_data",
            Map.of(
                "mime_type", inputImage.mimeType(),
                "data", Base64.getEncoder().encodeToString(inputImage.content())
            )
        );
    }

    private GeneratedImage extractGeneratedImage(String responseBody) throws JsonProcessingException {
        JsonNode responseNode = objectMapper.readTree(responseBody);
        JsonNode partsNode = responseNode.path("candidates").path(0).path("content").path("parts");
        if (!partsNode.isArray()) {
            throw processingFailed();
        }

        for (JsonNode partNode : partsNode) {
            GeneratedImage inlineImage = extractInlineImage(partNode);
            if (inlineImage != null) {
                return inlineImage;
            }

            GeneratedImage downloadedImage = extractFileImage(partNode);
            if (downloadedImage != null) {
                return downloadedImage;
            }
        }

        throw processingFailed();
    }

    private GeneratedImage extractInlineImage(JsonNode partNode) {
        JsonNode inlineDataNode = child(partNode, "inlineData", "inline_data");
        if (inlineDataNode == null || inlineDataNode.isNull()) {
            return null;
        }

        String mimeType = text(child(inlineDataNode, "mimeType", "mime_type"));
        String base64Data = text(child(inlineDataNode, "data"));
        if (!StringUtils.hasText(mimeType) || !StringUtils.hasText(base64Data)) {
            throw processingFailed();
        }

        try {
            return new GeneratedImage(Base64.getDecoder().decode(base64Data), mimeType);
        } catch (IllegalArgumentException exception) {
            throw processingFailed();
        }
    }

    private GeneratedImage extractFileImage(JsonNode partNode) {
        JsonNode fileDataNode = child(partNode, "fileData", "file_data");
        if (fileDataNode == null || fileDataNode.isNull()) {
            return null;
        }

        String fileUri = text(child(fileDataNode, "fileUri", "file_uri"));
        if (!StringUtils.hasText(fileUri)) {
            throw processingFailed();
        }

        ResponseEntity<byte[]> response = download(fileUri);
        byte[] content = response.getBody();
        if (content == null || content.length == 0) {
            throw processingFailed();
        }

        String mimeType = text(child(fileDataNode, "mimeType", "mime_type"));
        if (!StringUtils.hasText(mimeType)) {
            mimeType = resolveImageMimeType(response.getHeaders(), fileUri);
        }

        return new GeneratedImage(content, mimeType);
    }

    private InputImage loadImage(String imageSource) {
        if (!StringUtils.hasText(imageSource)) {
            throw processingFailed();
        }

        if (imageSource.startsWith("data:")) {
            return parseDataUrl(imageSource);
        }

        String downloadableImageSource = resolveDownloadableImageSource(imageSource);
        ResponseEntity<byte[]> response = download(downloadableImageSource);
        byte[] content = response.getBody();
        if (content == null || content.length == 0) {
            throw processingFailed();
        }

        return new InputImage(content, resolveImageMimeType(response.getHeaders(), downloadableImageSource));
    }

    private String resolveDownloadableImageSource(String imageSource) {
        if (imageSource.startsWith("s3://")) {
            return mediaStorageClient.regenerateSignedUrl(imageSource);
        }

        return imageSource;
    }

    private ResponseEntity<byte[]> download(String imageSource) {
        try {
            return withTransientRetry(() -> downloadRestClient.get()
                .uri(URI.create(imageSource))
                .retrieve()
                .toEntity(byte[].class));
        } catch (RestClientResponseException exception) {
            throw providerUnavailable();
        } catch (RestClientException exception) {
            throw providerUnavailable();
        }
    }

    private InputImage parseDataUrl(String imageSource) {
        int commaIndex = imageSource.indexOf(',');
        if (commaIndex <= 5) {
            throw processingFailed();
        }

        String metadata = imageSource.substring(5, commaIndex);
        String data = imageSource.substring(commaIndex + 1);
        if (!metadata.endsWith(";base64")) {
            throw processingFailed();
        }

        String mimeType = metadata.substring(0, metadata.length() - ";base64".length());
        if (!StringUtils.hasText(mimeType) || !StringUtils.hasText(data)) {
            throw processingFailed();
        }

        try {
            return new InputImage(Base64.getDecoder().decode(data), mimeType);
        } catch (IllegalArgumentException exception) {
            throw processingFailed();
        }
    }

    private String resolveImageMimeType(HttpHeaders headers, String imageSource) {
        MediaType contentType = headers.getContentType();
        if (contentType != null && "image".equalsIgnoreCase(contentType.getType())) {
            return contentType.toString();
        }

        String guessed = URLConnection.guessContentTypeFromName(imageSource);
        if (guessed != null && guessed.startsWith("image/")) {
            return guessed;
        }

        throw processingFailed();
    }

    private JsonNode child(JsonNode node, String... fieldNames) {
        for (String fieldName : fieldNames) {
            JsonNode childNode = node.get(fieldName);
            if (childNode != null) {
                return childNode;
            }
        }
        return null;
    }

    private String text(JsonNode node) {
        if (node == null || node.isNull() || !node.isTextual()) {
            return null;
        }
        return node.asText();
    }

    private static RestClient createGeminiRestClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.Gemini gemini = requireGeminiProperties(properties);
        return restClientBuilder
            .baseUrl(normalizeBaseUrl(gemini.getBaseUrl()))
            .defaultHeader("x-goog-api-key", gemini.getApiKey())
            .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
            .requestFactory(requestFactory(properties))
            .build();
    }

    private static RestClient createDownloadRestClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties
    ) {
        return restClientBuilder
            .requestFactory(requestFactory(properties))
            .build();
    }

    private static SimpleClientHttpRequestFactory requestFactory(VirtualTryOnGenerationProperties properties) {
        Duration timeout = properties.getTimeout() == null ? Duration.ofSeconds(120) : properties.getTimeout();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) timeout.toMillis());
        requestFactory.setReadTimeout((int) timeout.toMillis());
        return requestFactory;
    }

    private static VirtualTryOnGenerationProperties.Gemini requireGeminiProperties(
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.Gemini gemini = properties.getGemini();
        if (gemini == null) {
            throw new IllegalStateException("Gemini virtual try-on provider requires configuration.");
        }

        if (!StringUtils.hasText(gemini.getApiKey())) {
            throw new IllegalStateException("Gemini virtual try-on provider requires GEMINI_API_KEY.");
        }

        if (!StringUtils.hasText(gemini.getModel())) {
            throw new IllegalStateException("Gemini virtual try-on provider requires GEMINI_MODEL.");
        }

        if (!StringUtils.hasText(gemini.getBaseUrl())) {
            throw new IllegalStateException("Gemini virtual try-on provider requires GEMINI_BASE_URL.");
        }

        return gemini;
    }

    private static VirtualTryOnGenerationProperties.Replicate requireReplicateProperties(
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.Replicate replicate = properties.getReplicate();
        if (replicate == null || !StringUtils.hasText(replicate.getMannequinImageUrl())) {
            throw new IllegalStateException("Gemini virtual try-on provider requires a mannequin image URL.");
        }
        return replicate;
    }

    private static String normalizeBaseUrl(String baseUrl) {
        String normalized = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        if (normalized.endsWith("/v1beta")) {
            return normalized.substring(0, normalized.length() - "/v1beta".length());
        }
        return normalized;
    }

    private <T> T withTransientRetry(Supplier<T> action) {
        RestClientException lastException = null;
        for (int attempt = 1; attempt <= TRANSIENT_ATTEMPTS; attempt++) {
            try {
                return action.get();
            } catch (RestClientResponseException exception) {
                throw exception;
            } catch (RestClientException exception) {
                lastException = exception;
                if (attempt == TRANSIENT_ATTEMPTS) {
                    throw exception;
                }
            }
        }

        throw lastException == null ? providerUnavailable() : lastException;
    }

    private ApiException providerUnavailable() {
        return new ApiException(
            "SERVICE_UNAVAILABLE",
            "Virtual try-on provider is unavailable.",
            HttpStatus.SERVICE_UNAVAILABLE
        );
    }

    private ApiException processingFailed() {
        return new ApiException(
            "MEDIA_PROCESSING_FAILED",
            "Media processing failed.",
            HttpStatus.INTERNAL_SERVER_ERROR
        );
    }

    private record InputImage(byte[] content, String mimeType) {
    }

    private record GeneratedImage(byte[] content, String mimeType) {
    }
}
