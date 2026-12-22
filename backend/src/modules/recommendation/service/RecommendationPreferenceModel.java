package modules.recommendation.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.RecommendationPreferenceLearningProperties;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.support.ClothingColorPalette;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class RecommendationPreferenceModel {

    private static final Set<String> NEUTRAL_COLORS = Set.of(
        "black",
        "white",
        "gray",
        "charcoal",
        "navy",
        "brown",
        "beige",
        "ivory",
        "khaki"
    );

    private static final Map<String, String> OCCASION_ALIASES = Map.ofEntries(
        Map.entry("work", "work"),
        Map.entry("meeting", "work"),
        Map.entry("office", "work"),
        Map.entry("interview", "work"),
        Map.entry("school", "school"),
        Map.entry("class", "school"),
        Map.entry("campus", "school"),
        Map.entry("date", "date"),
        Map.entry("dinner", "date"),
        Map.entry("travel", "travel"),
        Map.entry("trip", "travel"),
        Map.entry("weekend", "travel"),
        Map.entry("exercise", "exercise"),
        Map.entry("workout", "exercise"),
        Map.entry("gym", "exercise"),
        Map.entry("casual", "casual"),
        Map.entry("daily", "casual"),
        Map.entry("everyday", "casual")
    );

    private final Map<String, Double> featureWeights;
    private final double scoreMultiplier;

    @Autowired
    public RecommendationPreferenceModel(
        RecommendationPreferenceLearningProperties properties,
        ObjectMapper objectMapper
    ) {
        this(
            properties.isEnabled() ? loadFeatureWeights(properties.getWeightsPath(), objectMapper) : Map.of(),
            properties.getScoreMultiplier()
        );
    }

    RecommendationPreferenceModel(Map<String, Double> featureWeights, double scoreMultiplier) {
        this.featureWeights = Map.copyOf(featureWeights);
        this.scoreMultiplier = scoreMultiplier;
    }

    static RecommendationPreferenceModel disabled() {
        return new RecommendationPreferenceModel(Map.of(), 0.0d);
    }

    public double score(GenerateRecommendationRequest request, ClothingItemReferenceEntity item) {
        if (featureWeights.isEmpty() || item == null) {
            return 0.0d;
        }

        return extractFeatures(request, item).entrySet().stream()
            .mapToDouble(entry -> featureWeights.getOrDefault(entry.getKey(), 0.0d) * entry.getValue())
            .sum() * scoreMultiplier;
    }

    private static Map<String, Double> loadFeatureWeights(String weightsPath, ObjectMapper objectMapper) {
        if (!StringUtils.hasText(weightsPath)) {
            return Map.of();
        }

        Path path = Path.of(weightsPath);
        if (!Files.isRegularFile(path)) {
            return Map.of();
        }

        try {
            JsonNode root = objectMapper.readTree(path.toFile());
            JsonNode featureWeightsNode = root.path("feature_weights");
            if (!featureWeightsNode.isObject()) {
                throw new IllegalStateException("Preference weights file must contain feature_weights object.");
            }

            Map<String, Double> weights = new LinkedHashMap<>();
            featureWeightsNode.fields().forEachRemaining(entry -> {
                if (entry.getValue().isNumber()) {
                    weights.put(entry.getKey(), entry.getValue().asDouble());
                }
            });
            return weights;
        } catch (IOException exception) {
            throw new IllegalStateException("Failed to load preference weights file: " + path, exception);
        }
    }

    private Map<String, Double> extractFeatures(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity item
    ) {
        Map<String, Double> features = new LinkedHashMap<>();
        String category = categoryValue(item.getCategory());
        Set<String> colors = colorValues(item.getColor());
        String season = seasonValue(item.getSeason());
        String occasion = normalizeOccasion(request == null ? null : request.getOccasion());
        String preferredStyle = normalize(request == null ? null : request.getPreferredStyle());
        String temperatureBucket = temperatureBucket(request == null ? null : request.getTemperatureCelsius());
        String weatherBucket = weatherBucket(request == null ? null : request.getWeatherCondition());

        put(features, "bias");
        put(features, "category:" + category);
        if (colors.isEmpty()) {
            put(features, "color:unknown");
            put(features, "color_group:unknown");
        } else {
            colors.forEach(color -> put(features, "color:" + color));
            colors.stream()
                .map(this::colorGroup)
                .forEach(group -> put(features, "color_group:" + group));
        }
        put(features, "season:" + season);
        put(features, "temp:" + temperatureBucket + "|category:" + category);
        put(features, "temp:" + temperatureBucket + "|season:" + season);
        put(features, "weather:" + weatherBucket + "|category:" + category);

        if (StringUtils.hasText(occasion)) {
            put(features, "occasion:" + occasion);
            put(features, "occasion:" + occasion + "|category:" + category);
        }

        styleTags(item).forEach(tag -> {
            put(features, "tag:" + tag);
            if (StringUtils.hasText(occasion)) {
                put(features, "occasion:" + occasion + "|tag:" + tag);
            }
            if (StringUtils.hasText(preferredStyle)) {
                put(features, "preferred_style:" + preferredStyle + "|tag:" + tag);
            }
            put(features, "weather:" + weatherBucket + "|tag:" + tag);
        });

        return features;
    }

    private Set<String> styleTags(ClothingItemReferenceEntity item) {
        if (item.getStyleTags() == null) {
            return Set.of();
        }

        return Arrays.stream(item.getStyleTags())
            .filter(StringUtils::hasText)
            .map(this::normalize)
            .collect(java.util.stream.Collectors.toSet());
    }

    private static void put(Map<String, Double> features, String name) {
        features.put(name, 1.0d);
    }

    private String normalizeOccasion(String value) {
        String normalized = normalize(value);
        return OCCASION_ALIASES.getOrDefault(normalized, normalized);
    }

    private String temperatureBucket(Double temperatureCelsius) {
        if (temperatureCelsius == null) {
            return "unknown";
        }
        if (temperatureCelsius <= 10.0d) {
            return "cold";
        }
        if (temperatureCelsius >= 27.0d) {
            return "hot";
        }
        return "mild";
    }

    private String weatherBucket(String weatherCondition) {
        String normalized = normalize(weatherCondition);
        if (!StringUtils.hasText(normalized)) {
            return "unknown";
        }
        if (normalized.contains("rain")) {
            return "rain";
        }
        if (normalized.contains("snow")) {
            return "snow";
        }
        if (normalized.contains("cloud")) {
            return "cloud";
        }
        return "clear";
    }

    private String colorGroup(String color) {
        if (NEUTRAL_COLORS.contains(color)) {
            return "neutral";
        }
        if (!StringUtils.hasText(color)) {
            return "unknown";
        }
        return "accent";
    }

    private Set<String> colorValues(String value) {
        List<String> paletteValues = ClothingColorPalette.values(value);
        if (!paletteValues.isEmpty()) {
            return Set.copyOf(paletteValues);
        }

        String normalized = normalize(value);
        return StringUtils.hasText(normalized) ? Set.of(normalized) : Set.of();
    }

    private String categoryValue(ClothingCategory category) {
        return category == null ? "" : category.getApiValue();
    }

    private String seasonValue(ClothingSeason season) {
        return season == null ? "" : season.getApiValue();
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
