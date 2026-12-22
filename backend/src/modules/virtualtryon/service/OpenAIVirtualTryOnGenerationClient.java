package modules.virtualtryon.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.net.URLConnection;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import modules.closet.entity.ClothingCategory;
import modules.media.service.MediaStorageClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Service
@ConditionalOnProperty(name = "wearhouse.virtual-tryon.generation.provider", havingValue = "openai")
public class OpenAIVirtualTryOnGenerationClient implements VirtualTryOnGenerationClient {

    private static final Logger log = LoggerFactory.getLogger(OpenAIVirtualTryOnGenerationClient.class);
    private static final String IMAGE_EDITS_PATH = "/images/edits";
    private static final String IMAGE_PART_FIELD = "image[]";
    private static final String LOCAL_MEDIA_PREFIX = "/media/local/";
    private static final int PROVIDER_ERROR_LOG_LIMIT = 500;
    private static final int TRANSIENT_ATTEMPTS = 2;
    private static final String TOP_PRESERVATION_INSTRUCTION = """
        Preserve this upper-body garment's neckline, sleeve length, hem length, fit, and closure details.
        Do not turn it into a different top type or merge it into an outer layer.
        """;
    private static final String BOTTOM_PRESERVATION_INSTRUCTION = """
        Preserve this lower-body garment's length, leg or skirt shape, waistband position, and silhouette.
        Do not turn trousers into shorts, skirts into pants, or fitted bottoms into loose unrelated shapes.
        """;
    private static final String OUTERWEAR_PRESERVATION_INSTRUCTION = """
        Preserve this outerwear item's layer role, front opening, lapels or collar, sleeve length, coat or jacket length,
        and visible construction details.
        Do not merge it into the inner top or replace it with a different jacket, coat, blazer, cardigan, or vest type.
        """;
    private static final String DRESS_PRESERVATION_INSTRUCTION = """
        Preserve this full-body garment's dress or jumpsuit structure, neckline, sleeve shape, waist position, and hem length.
        Do not split it into unrelated top and bottom garments.
        """;
    private static final String SHOE_PRESERVATION_INSTRUCTION = """
        Preserve the exact footwear type visible in the reference image, including toe shape, heel height, sole thickness,
        opening shape, ankle coverage, straps, laces, and material boundaries.
        Do not convert sneakers, loafers, dress shoes, heels, flats, or sandals into another footwear type.
        """;
    private static final String BOOT_PRESERVATION_INSTRUCTION = """
        This garment is boots, not low-cut shoes.
        Preserve the visible boot shaft height, ankle or calf coverage, opening shape, heel shape, and sole proportions.
        Do not convert these boots into sneakers, loafers, flats, sandals, or any other low-cut footwear.
        """;
    private static final String BAG_PRESERVATION_INSTRUCTION = """
        Preserve this bag's silhouette, strap placement, handle shape, closure, and carried position.
        Do not turn the bag into clothing or an unrelated accessory.
        """;
    private static final String ACCESSORY_PRESERVATION_INSTRUCTION = """
        Preserve this accessory's exact type, size, placement, and material appearance.
        Do not enlarge it into a garment or replace it with a different accessory type.
        """;

    private final RestClient openAiRestClient;
    private final RestClient downloadRestClient;
    private final MediaStorageClient mediaStorageClient;
    private final ObjectMapper objectMapper;
    private final String model;
    private final String fallbackMannequinImageSource;
    private final String size;
    private final String quality;
    private final String inputFidelity;
    private final String outputFormat;

    @Autowired
    public OpenAIVirtualTryOnGenerationClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        this(
            createOpenAiRestClient(restClientBuilder, properties),
            createDownloadRestClient(restClientBuilder, properties),
            properties,
            objectMapper,
            mediaStorageClient
        );
    }

    OpenAIVirtualTryOnGenerationClient(
        RestClient openAiRestClient,
        RestClient downloadRestClient,
        VirtualTryOnGenerationProperties properties,
        ObjectMapper objectMapper,
        MediaStorageClient mediaStorageClient
    ) {
        VirtualTryOnGenerationProperties.OpenAi openAi = requireOpenAiProperties(properties);
        this.openAiRestClient = openAiRestClient;
        this.downloadRestClient = downloadRestClient;
        this.mediaStorageClient = mediaStorageClient;
        this.objectMapper = objectMapper;
        this.model = openAi.getModel();
        this.fallbackMannequinImageSource = properties.getReplicate() == null
            ? null
            : properties.getReplicate().getMannequinImageUrl();
        this.size = openAi.getSize();
        this.quality = openAi.getQuality();
        this.inputFidelity = openAi.getInputFidelity();
        this.outputFormat = openAi.getOutputFormat();
    }

    @Override
    public GeneratedPreviewResult generate(VirtualTryOnGenerationInput input) {
        if (input == null || input.clothingItems() == null || input.clothingItems().isEmpty()) {
            throw processingFailed();
        }

        try {
            String responseBody = withTransientRetry(() -> openAiRestClient.post()
                .uri(IMAGE_EDITS_PATH)
                .contentType(MediaType.MULTIPART_FORM_DATA)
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
            log.warn(
                "Virtual try-on OpenAI provider returned an error. statusCode={}, responseSnippet={}",
                exception.getStatusCode().value(),
                responseSnippet(exception.getResponseBodyAsString())
            );
            if (isProviderInputError(exception)) {
                throw processingFailed();
            }
            throw providerUnavailable();
        } catch (RestClientException exception) {
            log.warn(
                "Virtual try-on OpenAI provider request failed. exceptionType={}, message={}",
                exception.getClass().getName(),
                exception.getMessage()
            );
            throw providerUnavailable();
        } catch (JsonProcessingException exception) {
            throw processingFailed();
        }
    }

    private MultiValueMap<String, Object> buildRequest(VirtualTryOnGenerationInput input) {
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        InputImage mannequinImage = loadOptionalMannequinImage(input);
        boolean mannequinAttached = mannequinImage != null;

        body.add("model", model);
        body.add("prompt", buildPrompt(input, mannequinAttached));
        body.add("size", size);
        body.add("quality", quality);
        body.add("input_fidelity", inputFidelity);
        body.add("output_format", outputFormat);
        if (mannequinAttached) {
            body.add(IMAGE_PART_FIELD, imagePart(mannequinImage, "mannequin"));
        }

        int index = 1;
        for (VirtualTryOnGenerationInput.ClothingItem clothingItem : input.clothingItems()) {
            if (!StringUtils.hasText(clothingItem.imageUrl())) {
                throw processingFailed();
            }
            body.add(IMAGE_PART_FIELD, imagePart(loadImage(clothingItem.imageUrl()), "garment-" + index));
            index++;
        }
        return body;
    }

    private String buildPrompt(VirtualTryOnGenerationInput input, boolean mannequinAttached) {
        StringBuilder prompt = new StringBuilder();
        if (mannequinAttached) {
            prompt.append("""
                Edit the first image as the model/mannequin image.
                Dress the person in the following garment reference images only.
                Preserve the person's pose, body proportions, lighting, and realistic styling.
                """);
        } else {
            prompt.append("""
                Create one realistic portrait virtual try-on image on a neutral model.
                Use the provided garment reference images only.
                Preserve garment colors, patterns, materials, and silhouettes as closely as possible.
                """);
        }
        if (input.mannequinPreset() != null && StringUtils.hasText(input.mannequinPreset().description())) {
            prompt.append(System.lineSeparator())
                .append("Mannequin preset: ")
                .append(input.mannequinPreset().description());
        }
        prompt.append("""
            Do not invent extra garments, accessories, logos, text, or backgrounds.
            Some garment reference images may be person-worn photos or imperfect closet crops.
            Treat each reference as an item-level garment reference only: ignore the reference person's body, face, skin,
            pose, hair, hands, background, hanger, tags, and unrelated neighboring items.
            Transfer only the selected garment's visible color, pattern, material, silhouette, cut, closure, and details.
            Do not add missing outfit pieces. If no bottom garment is provided, avoid showing or styling lower-body clothing.
            If no top garment or dress is provided, avoid showing or styling upper-body clothing.
            For footwear references, preserve the exact footwear type, visible shaft height, sole shape, and coverage.
            Keep generous empty margin above the head and below the feet so the model and garments are not cropped.
            Use a zoomed-out composition with the full visible outfit centered inside the frame.
            Frame the image around only the provided garment categories when needed, while preserving top and bottom padding.
            Return one portrait virtual try-on image.
            """);

        int index = 1;
        for (VirtualTryOnGenerationInput.ClothingItem clothingItem : input.clothingItems()) {
            prompt.append(System.lineSeparator())
                .append("Garment ")
                .append(index)
                .append(": id=")
                .append(clothingItem.id());
            appendAttribute(prompt, "title", clothingItem.title());
            appendAttribute(prompt, "category", clothingItem.category() == null ? null : clothingItem.category().getApiValue());
            appendAttribute(prompt, "color", clothingItem.color());
            appendAttribute(prompt, "material", clothingItem.material());
            appendAttribute(prompt, "pattern", clothingItem.pattern());
            if (clothingItem.styleTags() != null && !clothingItem.styleTags().isEmpty()) {
                appendAttribute(prompt, "style_tags", clothingItem.styleTags().toString());
            }
            appendAttribute(prompt, "brand", clothingItem.brand());
            appendCategorySpecificInstruction(prompt, clothingItem);
            index++;
        }

        if (input.sourceOutfitItemIds() != null && !input.sourceOutfitItemIds().isEmpty()) {
            prompt.append(System.lineSeparator())
                .append("Source outfit item ids: ")
                .append(input.sourceOutfitItemIds());
        }

        return prompt.toString();
    }

    private InputImage loadOptionalMannequinImage(VirtualTryOnGenerationInput input) {
        String mannequinImageSource = resolveMannequinImageSource(input);
        if (!StringUtils.hasText(mannequinImageSource)) {
            return null;
        }

        try {
            return loadImage(mannequinImageSource);
        } catch (ApiException exception) {
            log.warn(
                "Virtual try-on mannequin image could not be loaded. Continuing with neutral generated model. errorCode={}",
                exception.getErrorCode()
            );
            return null;
        } catch (RuntimeException exception) {
            log.warn(
                "Virtual try-on mannequin image could not be loaded. Continuing with neutral generated model. exceptionType={}",
                exception.getClass().getName()
            );
            return null;
        }
    }

    private String resolveMannequinImageSource(VirtualTryOnGenerationInput input) {
        if (input != null
            && input.mannequinPreset() != null
            && StringUtils.hasText(input.mannequinPreset().imageSource())) {
            return input.mannequinPreset().imageSource();
        }

        return fallbackMannequinImageSource;
    }

    private void appendAttribute(StringBuilder prompt, String name, String value) {
        if (StringUtils.hasText(value)) {
            prompt.append(" ").append(name).append("=").append(value);
        }
    }

    private void appendCategorySpecificInstruction(
        StringBuilder prompt,
        VirtualTryOnGenerationInput.ClothingItem clothingItem
    ) {
        ClothingCategory category = clothingItem.category();
        if (category == null) {
            return;
        }
        if (isBootLikeFootwear(clothingItem)) {
            prompt.append(System.lineSeparator())
                .append(BOOT_PRESERVATION_INSTRUCTION.strip());
            return;
        }
        String instruction = switch (category) {
            case TOP -> TOP_PRESERVATION_INSTRUCTION;
            case BOTTOM -> BOTTOM_PRESERVATION_INSTRUCTION;
            case OUTERWEAR -> OUTERWEAR_PRESERVATION_INSTRUCTION;
            case DRESS -> DRESS_PRESERVATION_INSTRUCTION;
            case SHOES -> SHOE_PRESERVATION_INSTRUCTION;
            case BOOTS -> BOOT_PRESERVATION_INSTRUCTION;
            case BAG -> BAG_PRESERVATION_INSTRUCTION;
            case ACCESSORY -> ACCESSORY_PRESERVATION_INSTRUCTION;
        };
        prompt.append(System.lineSeparator())
            .append(instruction.strip());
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
            || title.contains("boots")
            || title.contains("bootie")
            || title.contains("부츠")
            || title.contains("워커");
    }

    private HttpEntity<ImageResource> imagePart(InputImage inputImage, String baseName) {
        String extension = extensionFor(inputImage.mimeType());
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(inputImage.mimeType()));
        return new HttpEntity<>(new ImageResource(
            inputImage.content(),
            "%s.%s".formatted(baseName, extension)
        ), headers);
    }

    private GeneratedImage extractGeneratedImage(String responseBody) throws JsonProcessingException {
        JsonNode responseNode = objectMapper.readTree(responseBody);
        JsonNode imageNode = responseNode.path("data").path(0);
        JsonNode base64Node = imageNode.path("b64_json");
        if (base64Node.isMissingNode() || !base64Node.isTextual() || !StringUtils.hasText(base64Node.asText())) {
            throw processingFailed();
        }

        try {
            byte[] content = Base64.getDecoder().decode(base64Node.asText());
            return new GeneratedImage(content, mimeTypeForOutputFormat(responseNode));
        } catch (IllegalArgumentException exception) {
            throw processingFailed();
        }
    }

    private String mimeTypeForOutputFormat(JsonNode responseNode) {
        JsonNode outputFormatNode = responseNode.path("output_format");
        String format = outputFormatNode.isTextual() && StringUtils.hasText(outputFormatNode.asText())
            ? outputFormatNode.asText()
            : outputFormat;

        return switch (format.toLowerCase(java.util.Locale.ROOT)) {
            case "png" -> MediaType.IMAGE_PNG_VALUE;
            case "webp" -> "image/webp";
            case "jpeg", "jpg" -> MediaType.IMAGE_JPEG_VALUE;
            default -> MediaType.IMAGE_JPEG_VALUE;
        };
    }

    private InputImage loadImage(String imageSource) {
        if (!StringUtils.hasText(imageSource)) {
            throw processingFailed();
        }

        if (imageSource.startsWith("data:")) {
            return parseDataUrl(imageSource);
        }

        if (imageSource.startsWith("file:")) {
            return loadLocalImage(Path.of(URI.create(imageSource)));
        }

        if (looksLikeWindowsAbsolutePath(imageSource) || imageSource.startsWith("\\\\")) {
            return loadLocalImage(Path.of(imageSource));
        }

        if (imageSource.startsWith(LOCAL_MEDIA_PREFIX)) {
            return loadLocalMediaImage(imageSource);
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

    private InputImage loadLocalImage(Path path) {
        try {
            byte[] content = Files.readAllBytes(path);
            if (content.length == 0) {
                throw processingFailed();
            }

            String mimeType = URLConnection.guessContentTypeFromName(path.getFileName().toString());
            if (mimeType == null || !mimeType.startsWith("image/")) {
                throw processingFailed();
            }

            return new InputImage(content, mimeType);
        } catch (java.io.IOException exception) {
            throw processingFailed();
        }
    }

    private InputImage loadLocalMediaImage(String imageSource) {
        String fileName = imageSource.substring(LOCAL_MEDIA_PREFIX.length());
        if (!StringUtils.hasText(fileName) || fileName.contains("/") || fileName.contains("\\")) {
            throw processingFailed();
        }

        return loadLocalImage(Path.of("uploads", "local-media", fileName).toAbsolutePath().normalize());
    }

    private ResponseEntity<byte[]> download(String imageSource) {
        try {
            return withTransientRetry(() -> downloadRestClient.get()
                .uri(URI.create(imageSource))
                .retrieve()
                .toEntity(byte[].class));
        } catch (RestClientResponseException exception) {
            log.warn(
                "Virtual try-on image download returned an error. statusCode={}, responseSnippet={}",
                exception.getStatusCode().value(),
                responseSnippet(exception.getResponseBodyAsString())
            );
            throw processingFailed();
        } catch (RestClientException exception) {
            log.warn(
                "Virtual try-on image download failed. exceptionType={}, message={}",
                exception.getClass().getName(),
                exception.getMessage()
            );
            throw processingFailed();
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

    private String extensionFor(String mimeType) {
        return switch (mimeType.toLowerCase(java.util.Locale.ROOT)) {
            case MediaType.IMAGE_PNG_VALUE -> "png";
            case "image/webp" -> "webp";
            case MediaType.IMAGE_JPEG_VALUE, "image/jpg" -> "jpg";
            default -> throw processingFailed();
        };
    }

    private static RestClient createOpenAiRestClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.OpenAi openAi = requireOpenAiProperties(properties);

        return restClientBuilder.clone()
            .baseUrl(normalizeBaseUrl(openAi.getBaseUrl()))
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + openAi.getApiKey())
            .requestFactory(requestFactory(properties))
            .build();
    }

    private static RestClient createDownloadRestClient(
        RestClient.Builder restClientBuilder,
        VirtualTryOnGenerationProperties properties
    ) {
        return restClientBuilder.clone()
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

    private static VirtualTryOnGenerationProperties.OpenAi requireOpenAiProperties(
        VirtualTryOnGenerationProperties properties
    ) {
        VirtualTryOnGenerationProperties.OpenAi openAi = properties.getOpenai();
        if (openAi == null) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires configuration.");
        }
        if (!StringUtils.hasText(openAi.getApiKey())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires OPENAI_API_KEY.");
        }
        if (!StringUtils.hasText(openAi.getModel())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires image model configuration.");
        }
        if (!StringUtils.hasText(openAi.getBaseUrl())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires OPENAI_BASE_URL.");
        }
        if (!StringUtils.hasText(openAi.getSize())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires image size configuration.");
        }
        if (!StringUtils.hasText(openAi.getQuality())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires image quality configuration.");
        }
        if (!StringUtils.hasText(openAi.getInputFidelity())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires image input fidelity configuration.");
        }
        if (!StringUtils.hasText(openAi.getOutputFormat())) {
            throw new IllegalStateException("OpenAI virtual try-on provider requires image output format configuration.");
        }
        return openAi;
    }

    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    private static boolean looksLikeWindowsAbsolutePath(String value) {
        return value.length() >= 3
            && Character.isLetter(value.charAt(0))
            && value.charAt(1) == ':'
            && (value.charAt(2) == '\\' || value.charAt(2) == '/');
    }

    private static boolean isProviderInputError(RestClientResponseException exception) {
        int statusCode = exception.getStatusCode().value();
        return statusCode >= 400
            && statusCode < 500
            && statusCode != HttpStatus.UNAUTHORIZED.value()
            && statusCode != HttpStatus.FORBIDDEN.value()
            && statusCode != HttpStatus.TOO_MANY_REQUESTS.value();
    }

    private static String responseSnippet(String responseBody) {
        if (!StringUtils.hasText(responseBody)) {
            return "";
        }

        String normalized = responseBody.replaceAll("\\s+", " ").trim();
        if (normalized.length() <= PROVIDER_ERROR_LOG_LIMIT) {
            return normalized;
        }

        return normalized.substring(0, PROVIDER_ERROR_LOG_LIMIT) + "...";
    }

    private <T> T withTransientRetry(Supplier<T> action) {
        RestClientException lastException = null;
        for (int attempt = 1; attempt <= TRANSIENT_ATTEMPTS; attempt++) {
            try {
                return action.get();
            } catch (RestClientResponseException exception) {
                lastException = exception;
                if (!isTransientProviderResponse(exception) || attempt == TRANSIENT_ATTEMPTS) {
                    throw exception;
                }
                log.warn(
                    "Virtual try-on OpenAI provider returned transient response. Retrying once. statusCode={}, responseSnippet={}",
                    exception.getStatusCode().value(),
                    responseSnippet(exception.getResponseBodyAsString())
                );
                pauseBeforeRetry();
            } catch (RestClientException exception) {
                lastException = exception;
                if (attempt == TRANSIENT_ATTEMPTS) {
                    throw exception;
                }
                log.warn(
                    "Virtual try-on OpenAI provider transient request failed. Retrying once. exceptionType={}, message={}",
                    exception.getClass().getName(),
                    exception.getMessage()
                );
                pauseBeforeRetry();
            }
        }

        throw lastException == null ? providerUnavailable() : lastException;
    }

    private static boolean isTransientProviderResponse(RestClientResponseException exception) {
        int statusCode = exception.getStatusCode().value();
        return statusCode == HttpStatus.TOO_MANY_REQUESTS.value() || statusCode >= 500;
    }

    private void pauseBeforeRetry() {
        try {
            Thread.sleep(750L);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw providerUnavailable();
        }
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

    private static class ImageResource extends ByteArrayResource {

        private final String filename;

        ImageResource(byte[] byteArray, String filename) {
            super(byteArray);
            this.filename = filename;
        }

        @Override
        public String getFilename() {
            return filename;
        }
    }
}
