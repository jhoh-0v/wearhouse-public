package modules.closet.service;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.ClothingAnalysisProperties;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.support.ClothingColorPalette;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;

@Service
@ConditionalOnProperty(name = "wearhouse.closet.analysis.provider", havingValue = "openai")
public class OpenAIClothingAnalysisPipeline implements ClothingAnalysisPipeline {

    private static final String CHAT_COMPLETIONS_PATH = "/chat/completions";
    private static final String RESPONSE_SCHEMA_NAME = "clothing_analysis_output";
    private static final int MAX_IMAGE_DIMENSION = 1280;
    private static final int MAX_STYLE_TAGS = 3;
    private static final List<String> CATEGORY_VALUES = List.of(
        "top",
        "bottom",
        "outerwear",
        "dress",
        "shoes",
        "boots",
        "bag",
        "accessory"
    );
    private static final List<String> SEASON_VALUES = List.of(
        "spring",
        "summer",
        "fall",
        "winter",
        "all_season"
    );
    private static final List<String> STYLE_TAG_VALUES = List.of(
        "casual",
        "minimal",
        "formal",
        "business",
        "classic",
        "street",
        "sporty",
        "outdoor",
        "vintage",
        "date"
    );
    private static final String SYSTEM_PROMPT = """
        You analyze a single WearHouse closet upload image.
        Return strict JSON that matches the schema.
        Identify the one main garment, footwear, bag, or accessory the user is registering.
        If the image includes a model wearing multiple garments, classify the dominant product shown for registration.
        Use only these category values: top, bottom, outerwear, dress, shoes, boots, bag, accessory.
        Classify waistcoats, vests, jackets, coats, blazers, cardigans, and other visible layer-over-tops as outerwear
        when they are the registration target, even if an inner shirt is also visible.
        A vest or waistcoat may be sleeveless, cropped, buttoned, and worn over a camisole or inner top; classify that
        registration target as outerwear, not as top, tank top, or blouse.
        Use boots for footwear with visible ankle or calf shaft coverage, including booties, ankle boots, heeled boots,
        and lace-up boots. Do not downgrade these to shoes and do not call boots a style tag.
        High-heeled ankle booties and lace-up booties are boots even when they look formal or low-cut; use shoes only
        for low footwear with no boot shaft or raised ankle upper.
        Normalize color to the WearHouse palette. If two or three garment colors are visually significant,
        return comma-separated palette values such as "red,blue"; otherwise return one palette value.
        Use only these color values: black, white, ivory, gray, charcoal, light_pink, pink, rose, mauve,
        peach, coral, light_blue, navy, blue, brown, beige, mint, green, khaki, red, burgundy, purple,
        yellow, orange, silver, gold.
        Estimate season from visible garment suitability; use all_season when uncertain.
        Assign at most three style_tags from: casual, minimal, formal, business, classic, street, sporty,
        outdoor, vintage, date.
        Do not infer material or pattern; those are out of scope for automatic recognition.
        """;

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final String model;
    private final DefaultClothingAnalysisPipeline fallbackPipeline = new DefaultClothingAnalysisPipeline();

    @Autowired
    public OpenAIClothingAnalysisPipeline(
        RestClient.Builder restClientBuilder,
        ClothingAnalysisProperties properties,
        ObjectMapper objectMapper
    ) {
        this(createRestClient(restClientBuilder, properties), properties, objectMapper);
    }

    OpenAIClothingAnalysisPipeline(
        RestClient restClient,
        ClothingAnalysisProperties properties,
        ObjectMapper objectMapper
    ) {
        ClothingAnalysisProperties.OpenAi openAi = requireOpenAiProperties(properties);
        this.restClient = restClient;
        this.objectMapper = objectMapper;
        this.model = openAi.getModel();
    }

    @Override
    public ClothingAnalysisResult analyze(
        String stableImageUrl,
        MultipartFile image,
        ClothingCategory requestedCategory,
        ClothingSeason requestedSeason
    ) {
        if (requestedCategory != null && requestedSeason != null) {
            ClothingAnalysisResult fallback = fallbackPipeline.analyze(stableImageUrl, image, requestedCategory, requestedSeason);
            return new ClothingAnalysisResult(
                requestedCategory,
                fallback.color(),
                null,
                null,
                requestedSeason,
                fallback.styleTags(),
                null
            );
        }

        try {
            String responseBody = restClient.post()
                .uri(CHAT_COMPLETIONS_PATH)
                .body(buildRequest(image))
                .retrieve()
                .body(String.class);

            if (!StringUtils.hasText(responseBody)) {
                throw invalidMetadata();
            }

            ClothingAnalysisResult result = parseResponse(responseBody);
            return new ClothingAnalysisResult(
                requestedCategory == null ? result.category() : requestedCategory,
                result.color(),
                null,
                null,
                requestedSeason == null ? result.season() : requestedSeason,
                result.styleTags(),
                result.brand()
            );
        } catch (ApiException exception) {
            throw exception;
        } catch (RestClientResponseException exception) {
            throw providerUnavailable();
        } catch (RestClientException exception) {
            throw providerUnavailable();
        } catch (JsonProcessingException exception) {
            throw invalidMetadata();
        } catch (java.io.IOException exception) {
            throw invalidMetadata();
        }
    }

    private ChatCompletionRequest buildRequest(MultipartFile image) throws java.io.IOException {
        InputImage inputImage = prepareImage(image);
        String dataUrl = "data:%s;base64,%s".formatted(
            inputImage.mimeType(),
            Base64.getEncoder().encodeToString(inputImage.content())
        );

        return new ChatCompletionRequest(
            model,
            List.of(
                new ChatMessage("system", SYSTEM_PROMPT),
                new ChatMessage("user", List.of(
                    new TextContentPart("text", "Analyze this closet upload image and return JSON only."),
                    new ImageContentPart("image_url", new ImageUrl(dataUrl, "high"))
                ))
            ),
            0.0d,
            new ResponseFormat(
                "json_schema",
                new JsonSchemaDefinition(
                    RESPONSE_SCHEMA_NAME,
                    true,
                    buildOutputSchema()
                )
            )
        );
    }

    private ClothingAnalysisResult parseResponse(String responseBody) throws JsonProcessingException {
        JsonNode responseNode = objectMapper.readTree(responseBody);
        JsonNode messageNode = responseNode.path("choices").path(0).path("message");
        if (messageNode.isMissingNode() || messageNode.isNull() || messageNode.hasNonNull("refusal")) {
            throw invalidMetadata();
        }

        JsonNode contentNode = messageNode.get("content");
        if (contentNode == null || contentNode.isNull() || !contentNode.isTextual() || !StringUtils.hasText(contentNode.asText())) {
            throw invalidMetadata();
        }

        JsonNode outputNode = objectMapper.readTree(contentNode.asText());
        OpenAiClothingAnalysisOutput output = objectMapper.treeToValue(outputNode, OpenAiClothingAnalysisOutput.class);
        if (output == null) {
            throw invalidMetadata();
        }

        ClothingCategory category = parseCategory(output.category());
        ClothingSeason season = parseSeason(output.season());
        String color = normalizeColor(output.color());
        List<String> styleTags = normalizeStyleTags(output.styleTags());
        return new ClothingAnalysisResult(
            category,
            color,
            null,
            null,
            season,
            styleTags,
            normalizeNullable(output.brand())
        );
    }

    private JsonNode buildOutputSchema() {
        var schema = objectMapper.createObjectNode();
        schema.put("type", "object");
        schema.set("properties", buildSchemaProperties());
        schema.set("required", objectMapper.valueToTree(List.of(
            "category",
            "color",
            "season",
            "style_tags",
            "brand"
        )));
        schema.put("additionalProperties", false);
        return schema;
    }

    private JsonNode buildSchemaProperties() {
        var properties = objectMapper.createObjectNode();
        properties.set("category", enumStringSchema(CATEGORY_VALUES));
        properties.set("color", stringSchema());
        properties.set("season", enumStringSchema(SEASON_VALUES));
        properties.set("style_tags", styleTagsSchema());
        properties.set("brand", nullableStringSchema());
        return properties;
    }

    private JsonNode enumStringSchema(List<String> values) {
        var node = objectMapper.createObjectNode();
        node.put("type", "string");
        node.set("enum", objectMapper.valueToTree(values));
        return node;
    }

    private JsonNode stringSchema() {
        var node = objectMapper.createObjectNode();
        node.put("type", "string");
        return node;
    }

    private JsonNode nullableStringSchema() {
        var node = objectMapper.createObjectNode();
        node.set("type", objectMapper.valueToTree(List.of("string", "null")));
        return node;
    }

    private JsonNode styleTagsSchema() {
        var node = objectMapper.createObjectNode();
        node.put("type", "array");
        node.set("items", enumStringSchema(STYLE_TAG_VALUES));
        return node;
    }

    private InputImage prepareImage(MultipartFile image) throws java.io.IOException {
        byte[] content = image.getBytes();
        BufferedImage original = ImageIO.read(new ByteArrayInputStream(content));
        if (original == null) {
            return new InputImage(content, resolveMimeType(image));
        }

        int width = original.getWidth();
        int height = original.getHeight();
        int maxDimension = Math.max(width, height);
        if (maxDimension <= MAX_IMAGE_DIMENSION) {
            return new InputImage(content, resolveMimeType(image));
        }

        double scale = MAX_IMAGE_DIMENSION / (double) maxDimension;
        int targetWidth = Math.max(1, (int) Math.round(width * scale));
        int targetHeight = Math.max(1, (int) Math.round(height * scale));
        BufferedImage resized = new BufferedImage(targetWidth, targetHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = resized.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(original, 0, 0, targetWidth, targetHeight, null);
        } finally {
            graphics.dispose();
        }

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(resized, "jpg", output);
        return new InputImage(output.toByteArray(), MediaType.IMAGE_JPEG_VALUE);
    }

    private String resolveMimeType(MultipartFile image) {
        if (StringUtils.hasText(image.getContentType()) && image.getContentType().startsWith("image/")) {
            return image.getContentType();
        }
        return MediaType.IMAGE_JPEG_VALUE;
    }

    private ClothingCategory parseCategory(String value) {
        try {
            return ClothingCategory.fromApiValue(value);
        } catch (RuntimeException exception) {
            throw invalidMetadata();
        }
    }

    private ClothingSeason parseSeason(String value) {
        try {
            return ClothingSeason.fromApiValue(value);
        } catch (RuntimeException exception) {
            throw invalidMetadata();
        }
    }

    private String normalizeColor(String value) {
        String normalized = ClothingColorPalette.normalize(value);
        if (!ClothingColorPalette.contains(normalized)) {
            throw invalidMetadata();
        }
        return normalized;
    }

    private List<String> normalizeStyleTags(List<String> styleTags) {
        if (styleTags == null) {
            return List.of();
        }

        return styleTags.stream()
            .filter(StringUtils::hasText)
            .map(value -> value.trim().toLowerCase(Locale.ROOT))
            .filter(STYLE_TAG_VALUES::contains)
            .distinct()
            .limit(MAX_STYLE_TAGS)
            .toList();
    }

    private String normalizeNullable(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        return value.trim();
    }

    private static RestClient createRestClient(
        RestClient.Builder restClientBuilder,
        ClothingAnalysisProperties properties
    ) {
        ClothingAnalysisProperties.OpenAi openAi = requireOpenAiProperties(properties);
        Duration timeout = properties.getTimeout() == null ? Duration.ofSeconds(45) : properties.getTimeout();

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) timeout.toMillis());
        requestFactory.setReadTimeout((int) timeout.toMillis());

        return restClientBuilder.clone()
            .baseUrl(normalizeBaseUrl(openAi.getBaseUrl()))
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + openAi.getApiKey())
            .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
            .requestFactory(requestFactory)
            .build();
    }

    private static ClothingAnalysisProperties.OpenAi requireOpenAiProperties(ClothingAnalysisProperties properties) {
        ClothingAnalysisProperties.OpenAi openAi = properties.getOpenai();
        if (openAi == null) {
            throw new IllegalStateException("OpenAI clothing analysis provider requires configuration.");
        }
        if (!StringUtils.hasText(openAi.getApiKey())) {
            throw new IllegalStateException("OpenAI clothing analysis provider requires OPENAI_API_KEY.");
        }
        if (!StringUtils.hasText(openAi.getModel())) {
            throw new IllegalStateException("OpenAI clothing analysis provider requires model configuration.");
        }
        if (!StringUtils.hasText(openAi.getBaseUrl())) {
            throw new IllegalStateException("OpenAI clothing analysis provider requires OPENAI_BASE_URL.");
        }
        return openAi;
    }

    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    private ApiException providerUnavailable() {
        return new ApiException(
            "SERVICE_UNAVAILABLE",
            "Clothing analysis provider is unavailable.",
            HttpStatus.SERVICE_UNAVAILABLE
        );
    }

    private ApiException invalidMetadata() {
        return new ApiException(
            "CLOTHING_ITEM_INVALID_METADATA",
            "Clothing metadata failed validation.",
            HttpStatus.BAD_REQUEST
        );
    }

    private record InputImage(byte[] content, String mimeType) {
    }

    private record ChatCompletionRequest(
        String model,
        List<ChatMessage> messages,
        Double temperature,
        @JsonProperty("response_format")
        ResponseFormat responseFormat
    ) {
    }

    private record ChatMessage(String role, Object content) {
    }

    private record TextContentPart(String type, String text) {
    }

    private record ImageContentPart(
        String type,
        @JsonProperty("image_url")
        ImageUrl imageUrl
    ) {
    }

    private record ImageUrl(String url, String detail) {
    }

    private record ResponseFormat(
        String type,
        @JsonProperty("json_schema")
        JsonSchemaDefinition jsonSchema
    ) {
    }

    private record JsonSchemaDefinition(
        String name,
        boolean strict,
        JsonNode schema
    ) {
    }

    private record OpenAiClothingAnalysisOutput(
        String category,
        String color,
        String season,
        List<String> styleTags,
        String brand
    ) {
    }
}
