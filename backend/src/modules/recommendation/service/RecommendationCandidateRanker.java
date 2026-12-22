package modules.recommendation.service;

import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.recommendation.entity.FeedbackType;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class RecommendationCandidateRanker {

    private static final int MAX_FEEDBACK_SIGNALS = 30;

    private final RecommendationPreferenceModel preferenceModel;

    public RecommendationCandidateRanker() {
        this(RecommendationPreferenceModel.disabled());
    }

    @Autowired
    public RecommendationCandidateRanker(RecommendationPreferenceModel preferenceModel) {
        this.preferenceModel = preferenceModel;
    }

    public List<ClothingItemReferenceEntity> rank(
        GenerateRecommendationRequest request,
        OutfitReferenceEntity sourceOutfit,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> candidates,
        List<RecommendationPreferenceSignal> preferenceSignals
    ) {
        Map<UUID, ClothingItemReferenceEntity> candidateById = candidates.stream()
            .collect(Collectors.toMap(ClothingItemReferenceEntity::getId, Function.identity()));
        Set<UUID> sourceOutfitItemIds = sourceOutfit == null || sourceOutfit.getClothingItemIds() == null
            ? Set.of()
            : new HashSet<>(Arrays.asList(sourceOutfit.getClothingItemIds()));

        return candidates.stream()
            .sorted(Comparator
                .comparingDouble((ClothingItemReferenceEntity item) -> score(
                    request,
                    item,
                    sourceOutfitItemIds,
                    sourceMarketplaceItem,
                    preferenceSignals,
                    candidateById
                ))
                .reversed()
                .thenComparing(item -> categoryPriority(item.getCategory()))
                .thenComparing(item -> item.getId().toString()))
            .toList();
    }

    private double score(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity item,
        Set<UUID> sourceOutfitItemIds,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<RecommendationPreferenceSignal> preferenceSignals,
        Map<UUID, ClothingItemReferenceEntity> candidateById
    ) {
        double score = 0.0d;

        if (sourceOutfitItemIds.contains(item.getId())) {
            score += 12.0d;
        }

        score += styleScore(request.getPreferredStyle(), item);
        score += occasionScore(request.getOccasion(), item);
        score += formalContextScore(request, item);
        score += travelContextScore(request, item);
        score += weatherScore(request.getWeatherCondition(), request.getTemperatureCelsius(), item);
        score += marketplaceContextScore(sourceMarketplaceItem, item);
        score += preferenceScore(item, preferenceSignals, candidateById);
        score += preferenceModel.score(request, item);

        return score;
    }

    private double marketplaceContextScore(
        ClothingItemReferenceEntity sourceMarketplaceItem,
        ClothingItemReferenceEntity candidate
    ) {
        if (sourceMarketplaceItem == null || candidate == null) {
            return 0.0d;
        }

        double score = 0.0d;
        ClothingCategory sourceCategory = sourceMarketplaceItem.getCategory();
        ClothingCategory candidateCategory = candidate.getCategory();

        if (sameTryOnSlot(sourceCategory, candidateCategory)) {
            score -= 30.0d;
        }

        score += categoryComplementScore(sourceCategory, candidateCategory);
        score += Math.min(3, tagOverlap(styleSignals(sourceMarketplaceItem), styleSignals(candidate))) * 2.0d;

        if (sameText(sourceMarketplaceItem.getColor(), candidate.getColor())) {
            score += 2.0d;
        }

        return score;
    }

    private double categoryComplementScore(ClothingCategory sourceCategory, ClothingCategory candidateCategory) {
        if (sourceCategory == null || candidateCategory == null) {
            return 0.0d;
        }

        return switch (sourceCategory) {
            case TOP -> switch (candidateCategory) {
                case BOTTOM -> 14.0d;
                case OUTERWEAR, SHOES, BOOTS, BAG -> 5.0d;
                case ACCESSORY -> 3.0d;
                default -> 0.0d;
            };
            case BOTTOM -> switch (candidateCategory) {
                case TOP -> 14.0d;
                case OUTERWEAR, SHOES, BOOTS, BAG -> 5.0d;
                case ACCESSORY -> 3.0d;
                default -> 0.0d;
            };
            case DRESS -> switch (candidateCategory) {
                case OUTERWEAR -> 7.0d;
                case SHOES, BOOTS -> 8.0d;
                case BAG -> 6.0d;
                case ACCESSORY -> 4.0d;
                default -> 0.0d;
            };
            case OUTERWEAR -> switch (candidateCategory) {
                case TOP, BOTTOM, DRESS -> 8.0d;
                case SHOES, BOOTS, BAG -> 4.0d;
                default -> 0.0d;
            };
            case SHOES, BOOTS -> switch (candidateCategory) {
                case TOP, BOTTOM, DRESS -> 7.0d;
                case OUTERWEAR, BAG -> 3.0d;
                default -> 0.0d;
            };
            case BAG, ACCESSORY -> switch (candidateCategory) {
                case TOP, BOTTOM, DRESS -> 6.0d;
                case OUTERWEAR, SHOES, BOOTS -> 3.0d;
                default -> 0.0d;
            };
        };
    }

    private double styleScore(String preferredStyle, ClothingItemReferenceEntity item) {
        if (!StringUtils.hasText(preferredStyle)) {
            return 0.0d;
        }

        Set<String> styleTokens = tokens(preferredStyle);
        Set<String> itemTags = styleSignals(item);

        double score = 0.0d;
        for (String styleToken : styleTokens) {
            Set<String> equivalentTokens = styleTokenEquivalents(styleToken);
            if (hasAny(itemTags, equivalentTokens)) {
                score += 8.0d;
            } else if (itemTags.stream().anyMatch(tag -> tag.contains(styleToken) || styleToken.contains(tag))) {
                score += 3.0d;
            }
        }
        return score;
    }

    private double occasionScore(String occasion, ClothingItemReferenceEntity item) {
        if (!StringUtils.hasText(occasion)) {
            return 0.0d;
        }

        Set<String> itemTags = styleSignals(item);
        String normalizedOccasion = normalize(occasion);
        if (Set.of("work", "meeting", "office", "interview", "업무", "회의", "면접").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("formal", "minimal", "classic", "workwear", "business"));
        }
        if (Set.of("class", "school", "campus", "수업", "학교", "강의").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("casual", "minimal", "street", "sporty"));
        }
        if (Set.of("date", "dinner", "데이트", "저녁").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("minimal", "classic", "formal", "vintage", "date"));
        }
        if (Set.of("travel", "trip", "weekend", "여행", "주말").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("casual", "sporty", "street", "outdoor"));
        }
        if (Set.of("exercise", "workout", "gym", "운동", "헬스").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("sporty", "outdoor"));
        }
        if (Set.of("casual", "daily", "everyday", "일상", "데일리").contains(normalizedOccasion)) {
            return tagMatchScore(itemTags, Set.of("casual", "minimal", "street"));
        }
        return 0.0d;
    }

    private double formalContextScore(GenerateRecommendationRequest request, ClothingItemReferenceEntity item) {
        if (!isFormalContext(request)) {
            return 0.0d;
        }

        Set<String> itemTags = styleSignals(item);
        String title = normalize(item.getTitle());
        double score = 0.0d;
        score += tagMatchScore(itemTags, Set.of("business", "formal", "classic")) * 1.5d;
        score += itemTags.contains("minimal") ? 5.0d : 0.0d;
        score -= tagMatchScore(itemTags, Set.of("sporty", "outdoor", "street")) * 2.5d;
        score -= itemTags.contains("casual") && !hasAny(itemTags, Set.of("business", "formal", "classic", "minimal"))
            ? 4.0d
            : 0.0d;

        if (containsAny(title, "suit", "blazer", "waistcoat", "slacks", "loafer", "oxford", "dress shirt",
            "formal shirt", "business shirt", "office shirt", "정장", "블레이저", "슬랙스", "로퍼",
            "정장 셔츠", "드레스 셔츠", "구두")) {
            score += 14.0d;
        }
        if (containsAny(title, "shorts", "half pants", "tank", "sleeveless", "hoodie", "sweatpants", "jersey",
            "tee", "t-shirt", "short sleeve", "bermuda", "track pants", "trackpants", "training pants",
            "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok", "fila",
            "반바지", "민소매", "나시", "후드", "트레이닝", "트랙팬츠", "레깅스", "져지", "운동복",
            "샌들", "슬리퍼", "티셔츠", "반팔")) {
            score -= 18.0d;
        }

        return score;
    }

    private double travelContextScore(GenerateRecommendationRequest request, ClothingItemReferenceEntity item) {
        if (!isTravelContext(request)) {
            return 0.0d;
        }

        Set<String> itemTags = styleSignals(item);
        String title = normalize(item.getTitle());
        double score = 0.0d;
        if (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))) {
            score += 6.0d;
        }
        if (item.getCategory() == ClothingCategory.BAG) {
            score += 5.0d;
            if (containsAny(title, "travel", "trip", "weekend", "crossbody", "backpack", "messenger", "duffel",
                "tote", "outdoor", "여행", "크로스백", "백팩", "배낭", "메신저", "더플", "토트", "아웃도어")) {
                score += 12.0d;
            } else if (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))) {
                score += 6.0d;
            } else if (hasAny(itemTags, Set.of("date", "formal", "business"))) {
                score -= 8.0d;
            }
        }
        if ((item.getCategory() == ClothingCategory.SHOES || item.getCategory() == ClothingCategory.BOOTS)
            && (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))
                || containsAny(title, "sneaker", "running", "walking", "boot", "hiking", "운동화", "스니커즈",
                    "러닝", "워킹", "부츠", "등산"))) {
            score += 5.0d;
        }
        if (item.getCategory() == ClothingCategory.OUTERWEAR
            && (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))
                || containsAny(title, "jacket", "parka", "windbreaker", "rain", "waterproof",
                    "자켓", "재킷", "파카", "바람막이", "레인", "방수"))) {
            Double temperatureCelsius = request.getTemperatureCelsius();
            score += temperatureCelsius == null || temperatureCelsius <= 22.0d ? 4.0d : 1.0d;
        }
        return score;
    }

    private double weatherScore(
        String weatherCondition,
        Double temperatureCelsius,
        ClothingItemReferenceEntity item
    ) {
        double score = 0.0d;
        ClothingSeason season = item.getSeason();

        if (temperatureCelsius != null) {
            if (temperatureCelsius <= 10.0d) {
                score += season == ClothingSeason.WINTER || season == ClothingSeason.ALL_SEASON ? 3.0d : -1.5d;
                score += item.getCategory() == ClothingCategory.OUTERWEAR ? 2.0d : 0.0d;
            } else if (temperatureCelsius >= 27.0d) {
                score += season == ClothingSeason.SUMMER || season == ClothingSeason.ALL_SEASON ? 3.0d : -1.5d;
                score += item.getCategory() == ClothingCategory.OUTERWEAR ? -2.0d : 0.0d;
            } else {
                score += season == ClothingSeason.SPRING
                    || season == ClothingSeason.FALL
                    || season == ClothingSeason.ALL_SEASON ? 2.0d : 0.0d;
            }
        }

        if (StringUtils.hasText(weatherCondition) && isWetWeather(normalize(weatherCondition))) {
            score += item.getCategory() == ClothingCategory.OUTERWEAR
                || item.getCategory() == ClothingCategory.SHOES
                || item.getCategory() == ClothingCategory.BOOTS
                ? 1.5d
                : 0.0d;
        }

        return score;
    }

    private double preferenceScore(
        ClothingItemReferenceEntity item,
        List<RecommendationPreferenceSignal> preferenceSignals,
        Map<UUID, ClothingItemReferenceEntity> candidateById
    ) {
        if (preferenceSignals == null || preferenceSignals.isEmpty()) {
            return 0.0d;
        }

        return preferenceSignals.stream()
            .limit(MAX_FEEDBACK_SIGNALS)
            .mapToDouble(signal -> signalScore(item, signal, candidateById))
            .sum();
    }

    private double signalScore(
        ClothingItemReferenceEntity item,
        RecommendationPreferenceSignal signal,
        Map<UUID, ClothingItemReferenceEntity> candidateById
    ) {
        double direction = switch (signal.feedbackType()) {
            case like -> 1.0d;
            case dislike -> -1.0d;
            case neutral -> 0.0d;
        };
        if (direction == 0.0d || signal.recommendedItemIds() == null) {
            return 0.0d;
        }

        double score = 0.0d;
        for (UUID recommendedItemId : signal.recommendedItemIds()) {
            ClothingItemReferenceEntity referenceItem = candidateById.get(recommendedItemId);
            if (referenceItem == null) {
                continue;
            }

            if (item.getId().equals(recommendedItemId)) {
                score += 8.0d * direction;
            }
            if (item.getCategory() == referenceItem.getCategory()) {
                score += 1.0d * direction;
            }
            if (sameText(item.getColor(), referenceItem.getColor())) {
                score += 2.0d * direction;
            }
            if (item.getSeason() == referenceItem.getSeason()) {
                score += 1.5d * direction;
            }
            score += Math.min(3, tagOverlap(styleSignals(item), styleSignals(referenceItem))) * 2.0d * direction;
        }

        return score;
    }

    private double tagMatchScore(Set<String> itemTags, Set<String> targetTags) {
        return itemTags.stream().filter(targetTags::contains).count() * 4.0d;
    }

    private boolean hasAny(Set<String> itemTags, Set<String> targetTags) {
        return itemTags.stream().anyMatch(targetTags::contains);
    }

    private int tagOverlap(Set<String> firstTags, Set<String> secondTags) {
        Set<String> overlap = new HashSet<>(firstTags);
        overlap.retainAll(secondTags);
        return overlap.size();
    }

    private Set<String> tokens(String value) {
        return Arrays.stream(normalize(value).split("[^a-z0-9가-힣]+"))
            .filter(StringUtils::hasText)
            .collect(Collectors.toSet());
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

    private Set<String> styleSignals(ClothingItemReferenceEntity item) {
        Set<String> signals = new HashSet<>(styleTags(item));
        String title = normalize(item.getTitle());
        ClothingCategory category = item.getCategory();

        if (containsAny(title, "business", "formal", "office", "workwear", "interview", "suit", "blazer",
            "waistcoat", "slacks", "loafer", "oxford", "dress shirt", "formal shirt", "business shirt",
            "office shirt", "formal shoes", "dress shoes",
            "비즈니스", "포멀", "오피스", "면접", "정장", "블레이저", "베스트", "조끼", "슬랙스", "로퍼", "구두",
            "정장 셔츠", "드레스 셔츠")) {
            signals.add("business");
            signals.add("formal");
            signals.add("classic");
        }
        if (containsAny(title, "classic", "클래식")) {
            signals.add("classic");
        }
        if (containsAny(title, "minimal", "simple", "basic", "plain",
            "미니멀", "심플", "베이직", "무지")) {
            signals.add("minimal");
        }
        if (containsAny(title, "hoodie", "jeans", "denim", "tee", "t-shirt", "sneaker", "shorts", "bermuda",
            "casual", "후드", "청바지", "데님", "티셔츠", "운동화", "스니커즈", "반바지", "캐주얼")) {
            signals.add("casual");
        }
        if (containsAny(title, "cargo", "oversize", "graphic", "street",
            "카고", "오버핏", "그래픽", "스트릿")) {
            signals.add("street");
        }
        if (containsAny(title, "training", "track pants", "trackpants", "training pants", "jersey", "running",
            "gym", "sport", "sports", "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok",
            "fila", "bermuda", "트레이닝", "트랙팬츠", "져지", "러닝", "헬스", "운동복", "스포츠", "레깅스", "요가")) {
            signals.add("sporty");
        }
        if (containsAny(title, "windbreaker", "parka", "hiking", "outdoor", "rain",
            "바람막이", "파카", "등산", "아웃도어", "레인")) {
            signals.add("outdoor");
        }
        if (containsAny(title, "travel", "trip", "weekend", "crossbody", "backpack", "messenger", "duffel",
            "tote", "여행", "주말", "크로스백", "백팩", "배낭", "메신저", "더플", "토트")) {
            signals.add("casual");
            signals.add("outdoor");
        }
        if (containsAny(title, "vintage", "retro", "빈티지", "레트로")) {
            signals.add("vintage");
        }
        if (containsAny(title, "date", "romantic", "데이트", "로맨틱")) {
            signals.add("date");
        }
        if (category == ClothingCategory.DRESS && containsAny(title, "dress", "gown", "onepiece", "one-piece", "원피스", "드레스")) {
            signals.add("date");
            signals.add("formal");
            signals.add("classic");
        }

        return signals;
    }

    private Set<String> styleTokenEquivalents(String styleToken) {
        return switch (styleToken) {
            case "business" -> Set.of("business", "formal", "classic");
            case "formal" -> Set.of("formal", "business", "classic");
            case "classic" -> Set.of("classic", "formal", "business", "minimal");
            case "minimal" -> Set.of("minimal", "classic");
            case "date" -> Set.of("date", "classic", "formal", "minimal");
            case "casual" -> Set.of("casual", "minimal", "street");
            case "sporty" -> Set.of("sporty", "outdoor");
            case "outdoor" -> Set.of("outdoor", "sporty");
            case "street" -> Set.of("street", "casual");
            case "vintage" -> Set.of("vintage", "classic");
            default -> Set.of(styleToken);
        };
    }

    private boolean sameText(String first, String second) {
        return StringUtils.hasText(first)
            && StringUtils.hasText(second)
            && normalize(first).equals(normalize(second));
    }

    private boolean sameTryOnSlot(ClothingCategory first, ClothingCategory second) {
        if (first == null || second == null) {
            return false;
        }

        return normalizeTryOnSlot(first) == normalizeTryOnSlot(second);
    }

    private ClothingCategory normalizeTryOnSlot(ClothingCategory category) {
        return category == ClothingCategory.BOOTS ? ClothingCategory.SHOES : category;
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private boolean isFormalContext(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        String context = normalize(String.join(" ",
            request.getOccasion() == null ? "" : request.getOccasion(),
            request.getPreferredStyle() == null ? "" : request.getPreferredStyle()
        ));
        return containsAny(context,
            "interview", "meeting", "work", "office", "business", "formal", "classic",
            "면접", "회의", "업무", "출근", "비즈니스", "포멀", "클래식"
        );
    }

    private boolean isTravelContext(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        String occasion = normalize(request.getOccasion());
        return Set.of("travel", "trip", "weekend", "여행", "주말").contains(occasion);
    }

    private boolean isWetWeather(String normalizedWeather) {
        return normalizedWeather.contains("rain")
            || normalizedWeather.contains("snow")
            || normalizedWeather.contains("비")
            || normalizedWeather.contains("눈");
    }

    private boolean containsAny(String value, String... targets) {
        if (!StringUtils.hasText(value)) {
            return false;
        }

        for (String target : targets) {
            if (value.contains(target)) {
                return true;
            }
        }
        return false;
    }

    private int categoryPriority(ClothingCategory category) {
        if (category == null) {
            return 99;
        }

        return switch (category) {
            case TOP -> 0;
            case BOTTOM -> 1;
            case DRESS -> 2;
            case OUTERWEAR -> 3;
            case SHOES, BOOTS -> 4;
            case BAG -> 5;
            case ACCESSORY -> 6;
        };
    }
}
