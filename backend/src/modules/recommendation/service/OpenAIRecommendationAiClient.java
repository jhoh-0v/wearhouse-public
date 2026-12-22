package modules.recommendation.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.annotation.JsonProperty;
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
@ConditionalOnProperty(name = "wearhouse.recommendation.ai.provider", havingValue = "openai")
public class OpenAIRecommendationAiClient implements RecommendationAiClient {

    private static final String CHAT_COMPLETIONS_PATH = "/chat/completions";
    private static final String RESPONSE_SCHEMA_NAME = "recommendation_output";
    private static final List<String> REQUIRED_OUTPUT_FIELDS = List.of(
        "recommended_item_ids",
        "rationale",
        "confidence_score"
    );
    private static final String SYSTEM_PROMPT = """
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
        For rain, snow, chilly, or cold contexts, include one compatible outerwear item when candidate_items contains one.
        For temperature at or below 15°C, do not omit outerwear when a compatible outerwear candidate exists.
        For hot contexts above 27°C, avoid outerwear unless the occasion explicitly requires it.
        For travel, trip, or weekend contexts, prefer practical casual/outdoor combinations and include a travel,
        crossbody, backpack, outdoor, or casual bag when candidate_items contains one.
        Return strict JSON only and keep confidence_score null or between 0 and 1.
        """;

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final String model;

    @Autowired
    public OpenAIRecommendationAiClient(
        RestClient.Builder restClientBuilder,
        RecommendationAiProperties properties,
        ObjectMapper objectMapper
    ) {
        this(createRestClient(restClientBuilder, properties), properties, objectMapper);
    }

    OpenAIRecommendationAiClient(
        RestClient restClient,
        RecommendationAiProperties properties,
        ObjectMapper objectMapper
    ) {
        RecommendationAiProperties.OpenAi openAi = requireOpenAiProperties(properties);
        this.restClient = restClient;
        this.objectMapper = objectMapper;
        this.model = openAi.getModel();
    }

    @Override
    public IntermediateRecommendationOutput generate(RecommendationGenerationInput input) {
        try {
            String responseBody = restClient.post()
                .uri(CHAT_COMPLETIONS_PATH)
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
        JsonNode messageNode = responseNode.path("choices").path(0).path("message");

        if (messageNode.isMissingNode() || messageNode.isNull()) {
            throw generationFailed();
        }

        if (messageNode.hasNonNull("refusal")) {
            throw generationFailed();
        }

        JsonNode contentNode = messageNode.get("content");
        if (contentNode == null || contentNode.isNull() || !contentNode.isTextual() || !StringUtils.hasText(contentNode.asText())) {
            throw generationFailed();
        }

        JsonNode outputNode = objectMapper.readTree(contentNode.asText());
        for (String requiredField : REQUIRED_OUTPUT_FIELDS) {
            if (!outputNode.has(requiredField)) {
                throw generationFailed();
            }
        }

        OpenAiRecommendationOutput output = objectMapper.treeToValue(outputNode, OpenAiRecommendationOutput.class);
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

    private ChatCompletionRequest buildRequest(RecommendationGenerationInput input) throws JsonProcessingException {
        return new ChatCompletionRequest(
            model,
            List.of(
                new ChatMessage("system", SYSTEM_PROMPT),
                new ChatMessage("user", buildUserPrompt(input))
            ),
            0.2d,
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

    private String buildUserPrompt(RecommendationGenerationInput input) throws JsonProcessingException {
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

        return """
            Use the following recommendation input.
            candidate_items already excludes any unavailable clothing items.
            Return item IDs only from candidate_items.

            %s
            """.formatted(objectMapper.writeValueAsString(payload));
    }

    private JsonNode buildOutputSchema() {
        JsonNode schema = objectMapper.createObjectNode();
        ((com.fasterxml.jackson.databind.node.ObjectNode) schema).put("type", "object");
        ((com.fasterxml.jackson.databind.node.ObjectNode) schema).set("properties", buildSchemaProperties());
        ((com.fasterxml.jackson.databind.node.ObjectNode) schema).set(
            "required",
            objectMapper.valueToTree(REQUIRED_OUTPUT_FIELDS)
        );
        ((com.fasterxml.jackson.databind.node.ObjectNode) schema).put("additionalProperties", false);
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
        node.set("type", objectMapper.valueToTree(List.of("string", "null")));
        return node;
    }

    private JsonNode nullableNumberSchema() {
        var node = objectMapper.createObjectNode();
        node.set("type", objectMapper.valueToTree(List.of("number", "null")));
        return node;
    }

    private static RestClient createRestClient(
        RestClient.Builder restClientBuilder,
        RecommendationAiProperties properties
    ) {
        RecommendationAiProperties.OpenAi openAi = requireOpenAiProperties(properties);
        Duration timeout = properties.getTimeout() == null ? Duration.ofSeconds(30) : properties.getTimeout();

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) timeout.toMillis());
        requestFactory.setReadTimeout((int) timeout.toMillis());

        return restClientBuilder
            .baseUrl(normalizeBaseUrl(openAi.getBaseUrl()))
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + openAi.getApiKey())
            .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
            .requestFactory(requestFactory)
            .build();
    }

    private static RecommendationAiProperties.OpenAi requireOpenAiProperties(RecommendationAiProperties properties) {
        RecommendationAiProperties.OpenAi openAi = properties.getOpenai();
        if (openAi == null) {
            throw new IllegalStateException("OpenAI recommendation provider requires configuration.");
        }

        if (!StringUtils.hasText(openAi.getApiKey())) {
            throw new IllegalStateException("OpenAI recommendation provider requires OPENAI_API_KEY.");
        }

        if (!StringUtils.hasText(openAi.getModel())) {
            throw new IllegalStateException("OpenAI recommendation provider requires OPENAI_MODEL.");
        }

        if (!StringUtils.hasText(openAi.getBaseUrl())) {
            throw new IllegalStateException("OpenAI recommendation provider requires OPENAI_BASE_URL.");
        }

        return openAi;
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

    private record ChatCompletionRequest(
        String model,
        List<ChatMessage> messages,
        Double temperature,
        @JsonProperty("response_format")
        ResponseFormat responseFormat
    ) {
    }

    private record ChatMessage(String role, String content) {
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

    private record OpenAiRecommendationOutput(
        List<UUID> recommendedItemIds,
        String rationale,
        Double confidenceScore
    ) {
    }
}
