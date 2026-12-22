package modules.virtualtryon.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.net.URI;
import java.time.Duration;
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
@ConditionalOnProperty(name = "wearhouse.virtual-tryon.generation.provider", havingValue = "replicate")
public class ReplicateVirtualTryOnGenerationClient implements VirtualTryOnGenerationClient {

    private static final int TRANSIENT_ATTEMPTS = 2;

    private final RestClient replicateRestClient;
    private final RestClient downloadRestClient;
    private final MediaStorageClient mediaStorageClient;
    private final ObjectMapper objectMapper;
    private final String model;
    private final String mannequinImageUrl;
    private final Duration timeout;

    @Autowired
    public ReplicateVirtualTryOnGenerationClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        this(
            createReplicateRestClient(restClientBuilder, properties),
            createDownloadRestClient(restClientBuilder, properties),
            properties,
            objectMapper,
            mediaStorageClient
        );
    }

    ReplicateVirtualTryOnGenerationClient(
        RestClient replicateRestClient,
        RestClient downloadRestClient,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        VirtualTryOnGenerationProperties.Replicate replicate = requireReplicateProperties(properties);
        this.replicateRestClient = replicateRestClient;
        this.downloadRestClient = downloadRestClient;
        this.mediaStorageClient = mediaStorageClient;
        this.objectMapper = objectMapper;
        this.model = replicate.getModel();
        this.mannequinImageUrl = replicate.getMannequinImageUrl();
        this.timeout = properties.getTimeout() == null ? Duration.ofSeconds(120) : properties.getTimeout();
    }

    @Override
    public GeneratedPreviewResult generate(VirtualTryOnGenerationInput input) {
        SlotMapping slotMapping = mapInput(input);

        try {
            String responseBody = withTransientRetry(() -> replicateRestClient.post()
                .uri(buildPredictionPath(model))
                .header("Prefer", "wait=" + waitSeconds(timeout))
                .body(buildPredictionRequest(slotMapping))
                .retrieve()
                .body(String.class));

            if (!StringUtils.hasText(responseBody)) {
                throw processingFailed();
            }

            String outputUrl = extractOutputUrl(responseBody);
            DownloadedImage downloadedImage = downloadImage(outputUrl);
            return new GeneratedPreviewResult(
                downloadedImage.content(),
                downloadedImage.mimeType(),
                slotMapping.requestedClothingItemIds()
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

    private SlotMapping mapInput(VirtualTryOnGenerationInput input) {
        if (input == null || input.clothingItems() == null || input.clothingItems().isEmpty()) {
            throw processingFailed();
        }

        VirtualTryOnGenerationInput.ClothingItem topItem = null;
        VirtualTryOnGenerationInput.ClothingItem bottomItem = null;
        VirtualTryOnGenerationInput.ClothingItem outerItem = null;
        VirtualTryOnGenerationInput.ClothingItem dressItem = null;

        for (VirtualTryOnGenerationInput.ClothingItem clothingItem : input.clothingItems()) {
            if (clothingItem == null || !StringUtils.hasText(clothingItem.imageUrl()) || clothingItem.category() == null) {
                throw processingFailed();
            }

            switch (clothingItem.category()) {
                case TOP -> topItem = assignSlot(topItem, clothingItem);
                case BOTTOM -> bottomItem = assignSlot(bottomItem, clothingItem);
                case OUTERWEAR -> outerItem = assignSlot(outerItem, clothingItem);
                case DRESS -> dressItem = assignSlot(dressItem, clothingItem);
                default -> throw processingFailed();
            }
        }

        if (topItem == null && bottomItem == null && outerItem == null && dressItem == null) {
            throw processingFailed();
        }

        return new SlotMapping(
            input.clothingItems().stream().map(VirtualTryOnGenerationInput.ClothingItem::id).toList(),
            topItem,
            bottomItem,
            outerItem,
            dressItem
        );
    }

    private VirtualTryOnGenerationInput.ClothingItem assignSlot(
        VirtualTryOnGenerationInput.ClothingItem existingItem,
        VirtualTryOnGenerationInput.ClothingItem newItem
    ) {
        if (existingItem != null) {
            throw processingFailed();
        }
        return newItem;
    }

    private Map<String, Object> buildPredictionRequest(SlotMapping slotMapping) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("model_image", mannequinImageUrl);
        putImageInput(input, "top_image", slotMapping.topItem());
        putImageInput(input, "bottom_image", slotMapping.bottomItem());
        putImageInput(input, "outer_image", slotMapping.outerItem());
        putImageInput(input, "dress_image", slotMapping.dressItem());

        return Map.of("input", input);
    }

    private void putImageInput(
        Map<String, Object> input,
        String fieldName,
        VirtualTryOnGenerationInput.ClothingItem clothingItem
    ) {
        if (clothingItem != null) {
            input.put(fieldName, resolveProviderImageUrl(clothingItem.imageUrl()));
        }
    }

    private String resolveProviderImageUrl(String imageUrl) {
        if (imageUrl.startsWith("s3://")) {
            return mediaStorageClient.regenerateSignedUrl(imageUrl);
        }

        return imageUrl;
    }

    private String extractOutputUrl(String responseBody) throws JsonProcessingException {
        JsonNode responseNode = objectMapper.readTree(responseBody);
        JsonNode outputNode = responseNode.get("output");

        if (outputNode == null || outputNode.isNull()) {
            throw processingFailed();
        }

        if (outputNode.isTextual() && StringUtils.hasText(outputNode.asText())) {
            return outputNode.asText();
        }

        if (outputNode.isArray() && !outputNode.isEmpty() && outputNode.get(0).isTextual()) {
            String outputUrl = outputNode.get(0).asText();
            if (StringUtils.hasText(outputUrl)) {
                return outputUrl;
            }
        }

        throw processingFailed();
    }

    private DownloadedImage downloadImage(String outputUrl) {
        ResponseEntity<byte[]> response = withTransientRetry(() -> downloadRestClient.get()
            .uri(URI.create(outputUrl))
            .retrieve()
            .toEntity(byte[].class));

        byte[] content = response.getBody();
        if (content == null || content.length == 0) {
            throw processingFailed();
        }

        String mimeType = resolveMimeType(response.getHeaders(), outputUrl);
        return new DownloadedImage(content, mimeType);
    }

    private String resolveMimeType(HttpHeaders headers, String outputUrl) {
        MediaType contentType = headers.getContentType();
        if (contentType != null && "image".equalsIgnoreCase(contentType.getType())) {
            return contentType.toString();
        }

        String normalizedUrl = outputUrl == null ? "" : outputUrl.toLowerCase();
        if (normalizedUrl.endsWith(".png")) {
            return MediaType.IMAGE_PNG_VALUE;
        }
        if (normalizedUrl.endsWith(".jpg") || normalizedUrl.endsWith(".jpeg")) {
            return MediaType.IMAGE_JPEG_VALUE;
        }

        throw processingFailed();
    }

    private static RestClient createReplicateRestClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.Replicate replicate = requireReplicateProperties(properties);
        SimpleClientHttpRequestFactory requestFactory = requestFactory(properties);

        return restClientBuilder
            .baseUrl(normalizeBaseUrl(replicate.getBaseUrl()))
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + replicate.getApiToken())
            .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
            .requestFactory(requestFactory)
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

    private static VirtualTryOnGenerationProperties.Replicate requireReplicateProperties(
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.Replicate replicate = properties.getReplicate();
        if (replicate == null) {
            throw new IllegalStateException("Replicate virtual try-on provider requires configuration.");
        }

        if (!StringUtils.hasText(replicate.getApiToken())) {
            throw new IllegalStateException("Replicate virtual try-on provider requires REPLICATE_API_TOKEN.");
        }

        if (!StringUtils.hasText(replicate.getModel())) {
            throw new IllegalStateException("Replicate virtual try-on provider requires model configuration.");
        }

        if (!StringUtils.hasText(replicate.getMannequinImageUrl())) {
            throw new IllegalStateException("Replicate virtual try-on provider requires a mannequin image URL.");
        }

        if (!StringUtils.hasText(replicate.getBaseUrl())) {
            throw new IllegalStateException("Replicate virtual try-on provider requires REPLICATE_BASE_URL.");
        }

        return replicate;
    }

    private static String buildPredictionPath(String model) {
        String[] parts = model.split("/", 2);
        if (parts.length != 2 || !StringUtils.hasText(parts[0]) || !StringUtils.hasText(parts[1])) {
            throw new IllegalStateException("Replicate virtual try-on model must use owner/name format.");
        }

        return "/models/%s/%s/predictions".formatted(parts[0], parts[1]);
    }

    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    private static long waitSeconds(Duration timeout) {
        long seconds = timeout == null ? 60 : timeout.toSeconds();
        return Math.max(1, seconds);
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

    private record SlotMapping(
        List<UUID> requestedClothingItemIds,
        VirtualTryOnGenerationInput.ClothingItem topItem,
        VirtualTryOnGenerationInput.ClothingItem bottomItem,
        VirtualTryOnGenerationInput.ClothingItem outerItem,
        VirtualTryOnGenerationInput.ClothingItem dressItem
    ) {
    }

    private record DownloadedImage(byte[] content, String mimeType) {
    }
}
