package modules.recommendation.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.RecommendationCompatibilityLearningProperties;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import modules.closet.entity.ClothingCategory;
import modules.closet.support.ClothingColorPalette;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class RecommendationCompatibilityModel {

    private static final Set<String> NEUTRAL_COLORS = Set.of(
        "black",
        "white",
        "gray",
        "charcoal",
        "navy",
        "brown",
        "beige",
        "ivory",
        "khaki",
        "블랙",
        "검정",
        "흰색",
        "화이트",
        "회색",
        "그레이",
        "차콜",
        "네이비",
        "브라운",
        "베이지",
        "아이보리",
        "카키"
    );

    private static final Map<String, String> OCCASION_ALIASES = Map.ofEntries(
        Map.entry("work", "work"),
        Map.entry("meeting", "work"),
        Map.entry("office", "work"),
        Map.entry("school", "school"),
        Map.entry("class", "school"),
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
    public RecommendationCompatibilityModel(
        RecommendationCompatibilityLearningProperties properties,
        ObjectMapper objectMapper
    ) {
        this(
            properties.isEnabled() ? loadFeatureWeights(properties.getWeightsPath(), objectMapper) : Map.of(),
            properties.getScoreMultiplier()
        );
    }

    RecommendationCompatibilityModel(Map<String, Double> featureWeights, double scoreMultiplier) {
        this.featureWeights = Map.copyOf(featureWeights);
        this.scoreMultiplier = scoreMultiplier;
    }

    static RecommendationCompatibilityModel disabled() {
        return new RecommendationCompatibilityModel(Map.of(), 0.0d);
    }

    public double score(GenerateRecommendationRequest request, List<ClothingItemReferenceEntity> items) {
        if (featureWeights.isEmpty() || items == null || items.isEmpty()) {
            return 0.0d;
        }

        return extractFeatures(request, items).entrySet().stream()
            .mapToDouble(entry -> featureWeights.getOrDefault(entry.getKey(), 0.0d) * entry.getValue())
            .sum() * scoreMultiplier;
    }

    private static Map<String, Double> loadFeatureWeights(String weightsPath, ObjectMapper objectMapper) {
        if (!StringUtils.hasText(weightsPath)) {
            throw new IllegalStateException("Compatibility learning is enabled but weights path is empty.");
        }

        Path path = Path.of(weightsPath);
        if (!Files.isRegularFile(path)) {
            throw new IllegalStateException("Compatibility weights file does not exist: " + path);
        }

        try {
            JsonNode root = objectMapper.readTree(path.toFile());
            JsonNode featureWeightsNode = root.path("feature_weights");
            if (!featureWeightsNode.isObject()) {
                throw new IllegalStateException("Compatibility weights file must contain feature_weights object.");
            }

            Map<String, Double> weights = new LinkedHashMap<>();
            featureWeightsNode.fields().forEachRemaining(entry -> {
                if (entry.getValue().isNumber()) {
                    weights.put(entry.getKey(), entry.getValue().asDouble());
                }
            });
            return weights;
        } catch (IOException exception) {
            throw new IllegalStateException("Failed to load compatibility weights file: " + path, exception);
        }
    }

    private Map<String, Double> extractFeatures(
        GenerateRecommendationRequest request,
        List<ClothingItemReferenceEntity> items
    ) {
        Map<String, Double> features = new LinkedHashMap<>();
        Map<String, Long> categoryCounts = categoryCounts(items);
        List<String> categories = items.stream()
            .map(item -> categoryValue(item.getCategory()))
            .filter(StringUtils::hasText)
            .sorted()
            .toList();
        List<String> colors = items.stream()
            .flatMap(item -> colorValues(item.getColor()).stream())
            .filter(StringUtils::hasText)
            .toList();
        List<String> colorGroups = colors.stream()
            .map(this::colorGroup)
            .sorted()
            .toList();
        Map<String, Long> tagCounts = tagCounts(items);
        String occasion = normalizeOccasion(request == null ? null : request.getOccasion());
        String preferredStyle = normalize(request == null ? null : request.getPreferredStyle());
        String temperatureBucket = temperatureBucket(request == null ? null : request.getTemperatureCelsius());
        String weatherBucket = weatherBucket(request == null ? null : request.getWeatherCondition());

        put(features, "bias");
        put(features, "item_count:" + Math.min(items.size(), 4));
        put(features, "skeleton:" + skeletonName(categoryCounts));

        categoryCounts.forEach((category, count) -> {
            if (count > 0) {
                put(features, "has:" + category);
                put(features, "category_count:" + category + ":" + Math.min(count, 2));
                put(features, "temp:" + temperatureBucket + "|has:" + category);
                put(features, "weather:" + weatherBucket + "|has:" + category);
            }
        });

        for (int index = 0; index < categories.size(); index++) {
            for (int next = index + 1; next < categories.size(); next++) {
                put(features, "category_pair:" + categories.get(index) + "+" + categories.get(next));
            }
        }

        long uniqueColorCount = colors.stream().distinct().count();
        if (uniqueColorCount > 0) {
            put(features, "color_count:" + Math.min(uniqueColorCount, 3));
        }
        colorGroups.forEach(group -> put(features, "color_group:" + group));
        for (int index = 0; index < colorGroups.size(); index++) {
            for (int next = index + 1; next < colorGroups.size(); next++) {
                put(features, "color_group_pair:" + colorGroups.get(index) + "+" + colorGroups.get(next));
            }
        }

        tagCounts.forEach((tag, count) -> {
            put(features, "tag_any:" + tag);
            if (StringUtils.hasText(preferredStyle) && tag.equals(preferredStyle)) {
                put(features, "preferred_style:" + preferredStyle + "|tag_any:" + tag);
            }
            if (count >= 2) {
                put(features, "tag_shared:" + tag);
                if (StringUtils.hasText(occasion)) {
                    put(features, "occasion:" + occasion + "|tag_shared:" + tag);
                }
                if (StringUtils.hasText(preferredStyle)) {
                    put(features, "preferred_style:" + preferredStyle + "|tag_shared:" + tag);
                }
            }
        });

        for (ClothingItemReferenceEntity item : items) {
            String category = categoryValue(item.getCategory());
            for (String tag : styleTags(item)) {
                put(features, "category_tag:" + category + "|" + tag);
            }
        }

        return features;
    }

    private Map<String, Long> categoryCounts(List<ClothingItemReferenceEntity> items) {
        Map<String, Long> counts = new LinkedHashMap<>();
        for (ClothingCategory category : ClothingCategory.values()) {
            counts.put(category.getApiValue(), 0L);
        }
        for (ClothingItemReferenceEntity item : items) {
            String category = categoryValue(item.getCategory());
            if (StringUtils.hasText(category)) {
                counts.put(category, counts.getOrDefault(category, 0L) + 1);
            }
        }
        return counts;
    }

    private String skeletonName(Map<String, Long> counts) {
        long top = counts.getOrDefault("top", 0L);
        long bottom = counts.getOrDefault("bottom", 0L);
        long dress = counts.getOrDefault("dress", 0L);
        long outerwear = counts.getOrDefault("outerwear", 0L);
        long shoes = counts.getOrDefault("shoes", 0L);
        boolean duplicateCore = top > 1 || bottom > 1 || dress > 1 || outerwear > 1 || shoes > 1;
        boolean supportOnly = top + bottom + dress == 0;
        boolean topBottom = top == 1 && bottom == 1 && dress == 0;
        boolean dressSkeleton = dress == 1 && top == 0 && bottom == 0;

        if (duplicateCore) {
            return "duplicate_core";
        }
        if (supportOnly) {
            return "support_only";
        }
        if (topBottom) {
            return "top_bottom";
        }
        if (dressSkeleton) {
            return "dress";
        }
        return "mixed_core";
    }

    private Map<String, Long> tagCounts(List<ClothingItemReferenceEntity> items) {
        Map<String, Long> counts = new HashMap<>();
        for (ClothingItemReferenceEntity item : items) {
            for (String tag : styleTags(item)) {
                counts.put(tag, counts.getOrDefault(tag, 0L) + 1);
            }
        }
        return counts;
    }

    private Set<String> styleTags(ClothingItemReferenceEntity item) {
        if (item.getStyleTags() == null) {
            return Set.of();
        }

        return Arrays.stream(item.getStyleTags())
            .filter(StringUtils::hasText)
            .map(this::normalize)
            .collect(Collectors.toSet());
    }

    private static void put(Map<String, Double> features, String name) {
        features.put(name, features.getOrDefault(name, 0.0d) + 1.0d);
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

    private List<String> colorValues(String value) {
        List<String> paletteValues = ClothingColorPalette.values(value);
        if (!paletteValues.isEmpty()) {
            return paletteValues;
        }

        String normalized = normalize(value);
        return StringUtils.hasText(normalized) ? List.of(normalized) : List.of();
    }

    private String categoryValue(ClothingCategory category) {
        return category == null ? "" : category.getApiValue();
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
