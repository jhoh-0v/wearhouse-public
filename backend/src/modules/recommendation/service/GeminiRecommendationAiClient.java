package modules.recommendation.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.RecommendationAiProperties;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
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

@Service
@ConditionalOnProperty(name = "wearhouse.recommendation.ai.provider", havingValue = "gemini")
public class GeminiRecommendationAiClient implements RecommendationAiClient {

    private static final List<String> REQUIRED_OUTPUT_FIELDS = List.of(
        "recommended_item_ids",
        "rationale",
        "confidence_score"
    );
    private static final String USER_PROMPT_TEMPLATE = """
        You generate outfit recommendations for WearHouse.
        Select one or more clothing item IDs using candidate_items only.
        Never invent item IDs, attributes, or clothing items.
        Treat candidate_items as ranked from strongest to weakest by backend filtering.
        Use preference_signals to prefer patterns from liked outfits and avoid patterns from disliked outfits.
        Use recent_recommendation_item_ids to avoid returning the same exact outfit again when viable alternatives exist.
        Prefer at least one item not used in the most recent recommendation when that still fits the request.
        Prefer source_outfit_item_ids when they fit the request context.
        Treat source_marketplace_item as a fixed item already included in the outfit.
        When source_marketplace_item is present, return complementary candidate_items only and never return the source marketplace item ID.
        Do not return candidate items that duplicate the visual slot of source_marketplace_item when better complements exist.
        Valid outfit skeletons include top + bottom, dress, or a single primary garment when the closet is sparse.
        Optional support items are outerwear, shoes, bag, and accessory.
        Do not return only support categories and do not return duplicate core categories.
        Use title, category, style_tags, season, and weather together.
        For interview, meeting, work, business, formal, or classic contexts, prefer business/formal/classic/minimal items.
        Avoid shorts, gym wear, outdoor-only, street-only, or sporty-only items for formal contexts when better candidates exist.
        For travel, trip, or weekend contexts, prefer practical casual/outdoor combinations and include a travel,
        crossbody, backpack, outdoor, or casual bag when candidate_items contains one.
        Return strict JSON only and keep confidence_score null or between 0 and 1.

        Use the following recommendation input.
        candidate_items already excludes any unavailable clothing items.
        Return item IDs only from candidate_items.

        %s
        """;

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final String model;

    @Autowired
    public GeminiRecommendationAiClient(
        RestClient.Builder restClientBuilder,
        RecommendationAiProperties properties,
        ObjectMapper objectMapper
    ) {
        this(createRestClient(restClientBuilder, properties), properties, objectMapper);
    }

    GeminiRecommendationAiClient(
        RestClient restClient,
        RecommendationAiProperties properties,
        ObjectMapper objectMapper
    ) {
        RecommendationAiProperties.Gemini gemini = requireGeminiProperties(properties);
        this.restClient = restClient;
        this.objectMapper = objectMapper;
        this.model = gemini.getModel();
    }

    @Override
    public IntermediateRecommendationOutput generate(RecommendationGenerationInput input) {
        try {
            String responseBody = restClient.post()
                .uri("/models/{model}:generateContent", model)
                .body(buildRequest(input))
                .retrieve()
                .body(String.class);

            if (!StringUtils.hasText(responseBody)) {
                throw generationFailed();
            }

            return parseResponse(responseBody);
        } catch (RestClientResponseException exception) {
            throw providerUnavailable();
        } catch (RestClientException exception) {
            throw providerUnavailable();
        } catch (JsonProcessingException exception) {
            throw generationFailed();
        }
    }

    private IntermediateRecommendationOutput parseResponse(String responseBody) throws JsonProcessingException {
        JsonNode responseNode = objectMapper.readTree(responseBody);
        JsonNode textNode = responseNode.path("candidates").path(0).path("content").path("parts").path(0).path("text");

        if (textNode.isMissingNode() || textNode.isNull() || !textNode.isTextual() || !StringUtils.hasText(textNode.asText())) {
            throw generationFailed();
        }

        JsonNode outputNode = objectMapper.readTree(textNode.asText());
        for (String requiredField : REQUIRED_OUTPUT_FIELDS) {
            if (!outputNode.has(requiredField)) {
                throw generationFailed();
            }
        }

        GeminiRecommendationOutput output = objectMapper.treeToValue(outputNode, GeminiRecommendationOutput.class);
        if (output == null || output.recommendedItemIds() == null) {
            throw generationFailed();
        }

        return new IntermediateRecommendationOutput(
            output.recommendedItemIds().size() > 0 ? output.recommendedItemIds().get(0) : null,
            output.recommendedItemIds().size() > 1 ? output.recommendedItemIds().get(1) : null,
            output.recommendedItemIds().size() > 2 ? output.recommendedItemIds().get(2) : null,
            output.recommendedItemIds().size() > 3 ? output.recommendedItemIds().get(3) : null,
            output.rationale(),
            output.confidenceScore(),
            output.recommendedItemIds()
        );
    }

    private GenerateContentRequest buildRequest(RecommendationGenerationInput input) throws JsonProcessingException {
        PromptPayload payload = new PromptPayload(
            new PromptContext(
                input.occasion(),
                input.weatherCondition(),
                input.temperatureCelsius(),
                input.preferredStyle(),
                input.excludedItemIds()
            ),
            input.candidateItems(),
            input.sourceMarketplaceItem(),
            input.sourceOutfitItemIds(),
            input.preferenceSignals(),
            input.recentRecommendationItemIds()
        );

        return new GenerateContentRequest(
            List.of(
                new Content(
                    "user",
                    List.of(new Part(USER_PROMPT_TEMPLATE.formatted(objectMapper.writeValueAsString(payload))))
                )
            ),
            new GenerationConfig(
                "application/json",
                0.2d,
                buildResponseJsonSchema()
            )
        );
    }

    private JsonNode buildResponseJsonSchema() {
        var schema = objectMapper.createObjectNode();
        schema.put("type", "object");
        schema.set("properties", buildSchemaProperties());
        schema.set("required", objectMapper.valueToTree(REQUIRED_OUTPUT_FIELDS));
        schema.set(
            "propertyOrdering",
            objectMapper.valueToTree(List.of("recommended_item_ids", "rationale", "confidence_score"))
        );
        schema.put("additionalProperties", false);
        return schema;
    }

    private JsonNode buildSchemaProperties() {
        var properties = objectMapper.createObjectNode();
        properties.set("recommended_item_ids", recommendedItemIdsSchema());
        properties.set("rationale", nullableStringSchema());
        properties.set("confidence_score", nullableNumberSchema());
        return properties;
    }

    private JsonNode recommendedItemIdsSchema() {
        var node = objectMapper.createObjectNode();
        node.put("type", "array");
        node.set("items", uuidSchema());
        node.put("minItems", 1);
        return node;
    }

    private JsonNode uuidSchema() {
        var node = objectMapper.createObjectNode();
        node.put("type", "string");
        node.put("format", "uuid");
        return node;
    }

    private JsonNode nullableStringSchema() {
        var node = objectMapper.createObjectNode();
        node.set(
            "anyOf",
            objectMapper.valueToTree(List.of(
                java.util.Map.of("type", "string"),
                java.util.Map.of("type", "null")
            ))
        );
        return node;
    }

    private JsonNode nullableNumberSchema() {
        var node = objectMapper.createObjectNode();
        node.set(
            "anyOf",
            objectMapper.valueToTree(List.of(
                java.util.Map.of("type", "number"),
                java.util.Map.of("type", "null")
            ))
        );
        return node;
    }

    private static RestClient createRestClient(
        RestClient.Builder restClientBuilder,
        RecommendationAiProperties properties
    ) {
        RecommendationAiProperties.Gemini gemini = requireGeminiProperties(properties);
        Duration timeout = properties.getTimeout() == null ? Duration.ofSeconds(30) : properties.getTimeout();

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) timeout.toMillis());
        requestFactory.setReadTimeout((int) timeout.toMillis());

        return restClientBuilder
            .baseUrl(normalizeBaseUrl(gemini.getBaseUrl()))
            .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
            .defaultHeader("x-goog-api-key", gemini.getApiKey())
            .requestFactory(requestFactory)
            .build();
    }

    private static RecommendationAiProperties.Gemini requireGeminiProperties(RecommendationAiProperties properties) {
        RecommendationAiProperties.Gemini gemini = properties.getGemini();
        if (gemini == null) {
            throw new IllegalStateException("Gemini recommendation provider requires configuration.");
        }

        if (!StringUtils.hasText(gemini.getApiKey())) {
            throw new IllegalStateException("Gemini recommendation provider requires GEMINI_API_KEY.");
        }

        if (!StringUtils.hasText(gemini.getModel())) {
            throw new IllegalStateException("Gemini recommendation provider requires GEMINI_MODEL.");
        }

        if (!StringUtils.hasText(gemini.getBaseUrl())) {
            throw new IllegalStateException("Gemini recommendation provider requires GEMINI_BASE_URL.");
        }

        return gemini;
    }

    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    private ApiException providerUnavailable() {
        return new ApiException(
            "SERVICE_UNAVAILABLE",
            "Recommendation provider is unavailable.",
            HttpStatus.SERVICE_UNAVAILABLE
        );
    }

    private ApiException generationFailed() {
        return new ApiException(
            "RECOMMENDATION_GENERATION_FAILED",
            "Recommendation generation failed.",
            HttpStatus.BAD_REQUEST
        );
    }

    private record GenerateContentRequest(
        List<Content> contents,
        GenerationConfig generationConfig
    ) {
    }

    private record Content(
        String role,
        List<Part> parts
    ) {
    }

    private record Part(String text) {
    }

    private record GenerationConfig(
        String responseMimeType,
        Double temperature,
        JsonNode responseJsonSchema
    ) {
    }

    private record PromptPayload(
        PromptContext context,
        List<RecommendationGenerationInput.CandidateItem> candidateItems,
        RecommendationGenerationInput.CandidateItem sourceMarketplaceItem,
        List<UUID> sourceOutfitItemIds,
        List<RecommendationPreferenceSignal> preferenceSignals,
        List<List<UUID>> recentRecommendationItemIds
    ) {
    }

    private record PromptContext(
        String occasion,
        String weatherCondition,
        Double temperatureCelsius,
        String preferredStyle,
        List<UUID> excludedItemIds
    ) {
    }

    private record GeminiRecommendationOutput(
        List<UUID> recommendedItemIds,
        String rationale,
        Double confidenceScore
    ) {
    }
}
