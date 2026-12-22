package modules.recommendation.service;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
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
public class RecommendationOutfitCompatibilityScorer {

    private static final Set<String> NEUTRAL_COLORS = Set.of(
        "black",
        "white",
        "gray",
        "grey",
        "navy",
        "beige",
        "brown",
        "cream",
        "ivory",
        "charcoal",
        "khaki",
        "블랙",
        "검정",
        "흰색",
        "화이트",
        "회색",
        "그레이",
        "네이비",
        "베이지",
        "브라운",
        "아이보리",
        "차콜",
        "카키"
    );

    private final RecommendationCompatibilityModel compatibilityModel;

    public RecommendationOutfitCompatibilityScorer() {
        this(RecommendationCompatibilityModel.disabled());
    }

    @Autowired
    public RecommendationOutfitCompatibilityScorer(RecommendationCompatibilityModel compatibilityModel) {
        this.compatibilityModel = compatibilityModel;
    }

    public boolean isCompatible(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        return satisfiesCategorySkeleton(items)
            && !violatesFormalContext(items, request)
            && !violatesOccasionContext(items, request)
            && score(items, request) >= 35.0d;
    }

    public double score(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        if (items == null || items.isEmpty()) {
            return 0.0d;
        }

        boolean satisfiesCategorySkeleton = satisfiesCategorySkeleton(items);
        double score = satisfiesCategorySkeleton ? 50.0d : 0.0d;
        score += categorySupportScore(items, request);
        score += seasonScore(items, request == null ? null : request.getTemperatureCelsius());
        score += weatherScore(items, request == null ? null : request.getWeatherCondition());
        score += styleCohesionScore(items);
        score += colorHarmonyScore(items);
        score += travelContextScore(items, request);
        score += formalContextScore(items, request);
        score += violatesOccasionContext(items, request) ? -24.0d : 0.0d;
        if (satisfiesCategorySkeleton) {
            score += compatibilityModel.score(request, items);
        }
        return Math.max(0.0d, score);
    }

    private boolean satisfiesCategorySkeleton(List<ClothingItemReferenceEntity> items) {
        if (items == null || items.isEmpty()) {
            return false;
        }

        int topCount = categoryCount(items, ClothingCategory.TOP);
        int bottomCount = categoryCount(items, ClothingCategory.BOTTOM);
        int dressCount = categoryCount(items, ClothingCategory.DRESS);
        int outerwearCount = categoryCount(items, ClothingCategory.OUTERWEAR);
        int shoesCount = footwearCount(items);
        int bagCount = categoryCount(items, ClothingCategory.BAG);
        int accessoryCount = categoryCount(items, ClothingCategory.ACCESSORY);

        if (topCount > 1 || bottomCount > 1 || dressCount > 1 || outerwearCount > 1 || shoesCount > 1) {
            return false;
        }

        boolean topBottomOutfit = topCount == 1 && bottomCount == 1 && dressCount == 0;
        boolean dressOutfit = dressCount == 1 && topCount == 0 && bottomCount == 0;
        boolean sparsePrimaryOutfit = topCount + bottomCount + dressCount == 1;
        boolean hasOnlySupportCategories =
            topCount + bottomCount + dressCount == 0 && outerwearCount + shoesCount + bagCount + accessoryCount > 0;

        return !hasOnlySupportCategories && (topBottomOutfit || dressOutfit || sparsePrimaryOutfit);
    }

    private int categoryCount(List<ClothingItemReferenceEntity> items, ClothingCategory category) {
        return (int) items.stream()
            .filter(item -> item.getCategory() == category)
            .count();
    }

    private int footwearCount(List<ClothingItemReferenceEntity> items) {
        return (int) items.stream()
            .filter(item -> item.getCategory() == ClothingCategory.SHOES || item.getCategory() == ClothingCategory.BOOTS)
            .count();
    }

    private double categorySupportScore(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        double score = 0.0d;
        if (footwearCount(items) == 1) {
            score += 5.0d;
        }
        if (categoryCount(items, ClothingCategory.OUTERWEAR) == 1) {
            score += outerwearContextScore(request);
        }
        return score;
    }

    private double outerwearContextScore(GenerateRecommendationRequest request) {
        if (request == null) {
            return 2.0d;
        }

        Double temperatureCelsius = request.getTemperatureCelsius();
        String weatherCondition = normalize(request.getWeatherCondition());
        if (temperatureCelsius != null && temperatureCelsius <= 18.0d) {
            return 5.0d;
        }
        if (weatherCondition.contains("rain") || weatherCondition.contains("비")) {
            return 4.0d;
        }
        if (temperatureCelsius != null && temperatureCelsius >= 27.0d) {
            return -6.0d;
        }
        return 2.0d;
    }

    private double seasonScore(List<ClothingItemReferenceEntity> items, Double temperatureCelsius) {
        if (temperatureCelsius == null) {
            return 0.0d;
        }

        double score = 0.0d;
        for (ClothingItemReferenceEntity item : items) {
            ClothingSeason season = item.getSeason();
            if (season == null || season == ClothingSeason.ALL_SEASON) {
                score += 1.5d;
                continue;
            }

            if (temperatureCelsius <= 10.0d) {
                score += season == ClothingSeason.WINTER ? 3.0d : -2.0d;
            } else if (temperatureCelsius >= 27.0d) {
                score += season == ClothingSeason.SUMMER ? 3.0d : -2.0d;
            } else {
                score += season == ClothingSeason.SPRING || season == ClothingSeason.FALL ? 2.0d : 0.0d;
            }
        }
        return score;
    }

    private double weatherScore(List<ClothingItemReferenceEntity> items, String weatherCondition) {
        if (!StringUtils.hasText(weatherCondition)) {
            return 0.0d;
        }

        String normalizedWeather = normalize(weatherCondition);
        if (!isWetWeather(normalizedWeather)) {
            return 0.0d;
        }

        boolean hasWeatherReadyItem = items.stream()
            .anyMatch(item -> item.getCategory() == ClothingCategory.OUTERWEAR
                || item.getCategory() == ClothingCategory.SHOES
                || item.getCategory() == ClothingCategory.BOOTS
                || textContainsAny(item.getMaterial(), Set.of("waterproof", "nylon", "방수", "나일론"))
                || tags(item).stream().anyMatch(tag -> Set.of("outdoor", "sporty").contains(tag)));

        return hasWeatherReadyItem ? 4.0d : -4.0d;
    }

    private double styleCohesionScore(List<ClothingItemReferenceEntity> items) {
        Set<String> mergedTags = new HashSet<>();
        double overlapScore = 0.0d;

        for (ClothingItemReferenceEntity item : items) {
            Set<String> itemTags = tags(item);
            if (itemTags.isEmpty()) {
                continue;
            }

            Set<String> overlap = new HashSet<>(mergedTags);
            overlap.retainAll(itemTags);
            overlapScore += Math.min(2, overlap.size()) * 2.0d;
            mergedTags.addAll(itemTags);
        }

        return overlapScore;
    }

    private double colorHarmonyScore(List<ClothingItemReferenceEntity> items) {
        Set<String> colors = items.stream()
            .flatMap(item -> colorValues(item.getColor()).stream())
            .filter(StringUtils::hasText)
            .collect(HashSet::new, Set::add, Set::addAll);
        if (colors.isEmpty()) {
            return 0.0d;
        }

        long neutralCount = colors.stream()
            .filter(NEUTRAL_COLORS::contains)
            .count();
        long vividCount = colors.size() - neutralCount;

        double score = colors.size() <= 2 ? 4.0d : 0.0d;
        score += neutralCount > 0 ? 3.0d : 0.0d;
        score -= vividCount > 2 ? 8.0d : 0.0d;
        return score;
    }

    private double travelContextScore(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        if (request == null || !"travel".equals(normalizeOccasion(request.getOccasion()))) {
            return 0.0d;
        }

        double score = 0.0d;
        boolean hasTravelStyle = false;
        for (ClothingItemReferenceEntity item : items) {
            Set<String> itemTags = tags(item);
            String title = normalize(item.getTitle());
            if (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))) {
                hasTravelStyle = true;
            }
            if (item.getCategory() == ClothingCategory.BAG) {
                score += 3.0d;
                if (containsAny(title, Set.of("travel", "trip", "weekend", "crossbody", "backpack", "messenger",
                    "duffel", "tote", "outdoor", "여행", "크로스백", "백팩", "배낭", "메신저", "더플", "토트", "아웃도어"))) {
                    score += 7.0d;
                    hasTravelStyle = true;
                } else if (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))) {
                    score += 5.0d;
                } else if (hasAny(itemTags, Set.of("date", "formal", "business"))) {
                    score -= 5.0d;
                }
            }
            if ((item.getCategory() == ClothingCategory.SHOES || item.getCategory() == ClothingCategory.BOOTS)
                && (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))
                    || containsAny(title, Set.of("sneaker", "running", "walking", "boot", "hiking",
                        "운동화", "스니커즈", "러닝", "워킹", "부츠", "등산")))) {
                score += 3.0d;
                hasTravelStyle = true;
            }
            if (item.getCategory() == ClothingCategory.OUTERWEAR
                && (hasAny(itemTags, Set.of("casual", "outdoor", "sporty"))
                    || containsAny(title, Set.of("jacket", "parka", "windbreaker", "rain", "waterproof",
                        "자켓", "재킷", "파카", "바람막이", "레인", "방수")))) {
                Double temperatureCelsius = request.getTemperatureCelsius();
                score += temperatureCelsius == null || temperatureCelsius <= 22.0d ? 3.0d : 1.0d;
                hasTravelStyle = true;
            }
        }
        return hasTravelStyle ? score : score - 6.0d;
    }

    private double formalContextScore(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        if (!isFormalContext(request)) {
            return 0.0d;
        }

        double score = 0.0d;
        boolean hasFormalCue = false;
        for (ClothingItemReferenceEntity item : items) {
            Set<String> itemTags = tags(item);
            String title = normalize(item.getTitle());
            if (hasAny(itemTags, Set.of("business", "formal", "classic", "minimal"))
                || containsAny(title, Set.of("suit", "blazer", "waistcoat", "slacks", "loafer", "oxford",
                    "dress shirt", "formal shirt", "business shirt", "office shirt",
                    "정장", "블레이저", "슬랙스", "로퍼", "정장 셔츠", "드레스 셔츠", "구두"))) {
                hasFormalCue = true;
                score += 8.0d;
            }
            if (hasAny(itemTags, Set.of("sporty", "outdoor", "street"))
                || containsAny(title, Set.of("shorts", "half pants", "tank", "sleeveless", "hoodie", "sweatpants",
                    "jersey", "tee", "t-shirt", "short sleeve", "bermuda", "track pants", "trackpants",
                    "training pants", "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok", "fila",
                    "반바지", "민소매", "나시", "후드", "트레이닝", "트랙팬츠", "레깅스",
                    "져지", "운동복", "샌들", "슬리퍼", "티셔츠", "반팔"))) {
                score -= 18.0d;
            }
        }

        return hasFormalCue ? score : score - 12.0d;
    }

    private boolean violatesFormalContext(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        if (!isFormalContext(request)) {
            return false;
        }

        return items.stream().anyMatch(item -> {
            Set<String> itemTags = tags(item);
            String title = normalize(item.getTitle());
            return hasAny(itemTags, Set.of("sporty", "outdoor", "street"))
                || containsAny(title, Set.of("shorts", "half pants", "tank", "sleeveless", "hoodie", "sweatpants",
                    "jersey", "tee", "t-shirt", "short sleeve", "bermuda", "track pants", "trackpants",
                    "training pants", "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok", "fila",
                    "반바지", "민소매", "나시", "후드", "트레이닝", "트랙팬츠", "레깅스",
                    "져지", "운동복", "샌들", "슬리퍼", "티셔츠", "반팔"));
        });
    }

    private boolean violatesOccasionContext(
        List<ClothingItemReferenceEntity> items,
        GenerateRecommendationRequest request
    ) {
        if (request == null || items == null || items.isEmpty()) {
            return false;
        }

        Set<String> outfitTags = items.stream()
            .flatMap(item -> tags(item).stream())
            .collect(HashSet::new, Set::add, Set::addAll);
        String occasion = normalizeOccasion(request.getOccasion());
        if (preferredStyleIsRepresented(outfitTags, request.getPreferredStyle(), occasion)) {
            return false;
        }

        if (Set.of("exercise").contains(occasion)) {
            return hasAny(outfitTags, Set.of("formal", "business", "date"))
                && !hasAny(outfitTags, Set.of("sporty", "outdoor"));
        }
        if (Set.of("date").contains(occasion)) {
            return hasAny(outfitTags, Set.of("sporty", "outdoor"))
                && !hasAny(outfitTags, Set.of("date", "classic", "minimal", "formal"));
        }
        if (Set.of("travel").contains(occasion)) {
            return hasAny(outfitTags, Set.of("formal", "business"))
                && !hasAny(outfitTags, Set.of("casual", "outdoor", "sporty"));
        }
        if (Set.of("school").contains(occasion)) {
            return hasAny(outfitTags, Set.of("formal", "date"))
                && !hasAny(outfitTags, Set.of("casual", "minimal", "street"));
        }
        return false;
    }

    private String normalizeOccasion(String occasion) {
        String normalized = normalize(occasion);
        if (Set.of("exercise", "workout", "gym", "운동", "헬스").contains(normalized)) {
            return "exercise";
        }
        if (Set.of("date", "dinner", "데이트", "저녁").contains(normalized)) {
            return "date";
        }
        if (Set.of("travel", "trip", "weekend", "여행", "주말").contains(normalized)) {
            return "travel";
        }
        if (Set.of("school", "class", "campus", "학교", "수업", "강의").contains(normalized)) {
            return "school";
        }
        return normalized;
    }

    private Set<String> styleTokens(String value) {
        if (!StringUtils.hasText(value)) {
            return Set.of();
        }
        return Arrays.stream(normalize(value).split("[^a-z0-9가-힣]+"))
            .filter(StringUtils::hasText)
            .collect(HashSet::new, Set::add, Set::addAll);
    }

    private boolean preferredStyleIsRepresented(Set<String> outfitTags, String preferredStyle, String occasion) {
        Set<String> preferredTokens = styleTokens(preferredStyle);
        if (preferredTokens.isEmpty()) {
            return false;
        }

        for (String preferredToken : preferredTokens) {
            Set<String> equivalents = styleTokenEquivalents(preferredToken);
            if (hasAny(outfitTags, equivalents)) {
                return true;
            }
            if ("travel".equals(occasion)
                && "casual".equals(preferredToken)
                && hasAny(outfitTags, Set.of("casual", "outdoor", "sporty"))) {
                return true;
            }
            if ("work".equals(occasion)
                && Set.of("business", "formal", "classic", "minimal").contains(preferredToken)
                && hasAny(outfitTags, Set.of("business", "formal", "classic", "minimal"))) {
                return true;
            }
        }
        return false;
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

    private boolean isWetWeather(String normalizedWeather) {
        return normalizedWeather.contains("rain")
            || normalizedWeather.contains("snow")
            || normalizedWeather.contains("비")
            || normalizedWeather.contains("눈");
    }

    private boolean textContainsAny(String value, Set<String> targets) {
        String normalizedValue = normalize(value);
        return targets.stream().anyMatch(normalizedValue::contains);
    }

    private boolean containsAny(String value, Set<String> targets) {
        if (!StringUtils.hasText(value)) {
            return false;
        }

        return targets.stream().anyMatch(value::contains);
    }

    private boolean hasAny(Set<String> itemTags, Set<String> targetTags) {
        return itemTags.stream().anyMatch(targetTags::contains);
    }

    private boolean isFormalContext(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        String context = normalize(String.join(" ",
            request.getOccasion() == null ? "" : request.getOccasion(),
            request.getPreferredStyle() == null ? "" : request.getPreferredStyle()
        ));
        return containsAny(context, Set.of(
            "interview", "meeting", "work", "office", "business", "formal", "classic",
            "면접", "회의", "업무", "출근", "비즈니스", "포멀", "클래식"
        ));
    }

    private Set<String> tags(ClothingItemReferenceEntity item) {
        Set<String> tags = new HashSet<>();
        if (item.getStyleTags() != null) {
            Arrays.stream(item.getStyleTags())
                .filter(StringUtils::hasText)
                .map(this::normalize)
                .forEach(tags::add);
        }

        String title = normalize(item.getTitle());
        if (containsAny(title, Set.of("business", "formal", "office", "workwear", "interview", "suit", "blazer",
            "waistcoat", "slacks", "loafer", "oxford", "dress shirt", "formal shirt", "business shirt",
            "office shirt", "formal shoes", "dress shoes",
            "비즈니스", "포멀", "오피스", "면접", "정장", "블레이저", "베스트", "조끼", "슬랙스", "로퍼", "구두",
            "정장 셔츠", "드레스 셔츠"))) {
            tags.add("business");
            tags.add("formal");
            tags.add("classic");
        }
        if (containsAny(title, Set.of("classic", "클래식"))) {
            tags.add("classic");
        }
        if (containsAny(title, Set.of("minimal", "simple", "basic", "plain", "미니멀", "심플", "베이직", "무지"))) {
            tags.add("minimal");
        }
        if (containsAny(title, Set.of("hoodie", "jeans", "denim", "tee", "t-shirt", "sneaker", "shorts", "bermuda",
            "casual", "후드", "청바지", "데님", "티셔츠", "운동화", "스니커즈", "반바지", "캐주얼"))) {
            tags.add("casual");
        }
        if (containsAny(title, Set.of("cargo", "oversize", "graphic", "street", "카고", "오버핏", "그래픽", "스트릿"))) {
            tags.add("street");
        }
        if (containsAny(title, Set.of("training", "track pants", "trackpants", "training pants", "jersey", "running",
            "gym", "sport", "sports", "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok",
            "fila", "bermuda", "트레이닝", "트랙팬츠", "져지", "러닝", "헬스", "운동복", "스포츠", "레깅스", "요가"))) {
            tags.add("sporty");
        }
        if (containsAny(title, Set.of("windbreaker", "parka", "hiking", "outdoor", "rain",
            "바람막이", "파카", "등산", "아웃도어", "레인"))) {
            tags.add("outdoor");
        }
        if (containsAny(title, Set.of("travel", "trip", "weekend", "crossbody", "backpack", "messenger", "duffel",
            "tote", "여행", "주말", "크로스백", "백팩", "배낭", "메신저", "더플", "토트"))) {
            tags.add("casual");
            tags.add("outdoor");
        }
        if (containsAny(title, Set.of("vintage", "retro", "빈티지", "레트로"))) {
            tags.add("vintage");
        }
        if (containsAny(title, Set.of("date", "romantic", "데이트", "로맨틱"))) {
            tags.add("date");
        }
        if (item.getCategory() == ClothingCategory.DRESS
            && containsAny(title, Set.of("dress", "gown", "onepiece", "one-piece", "원피스", "드레스"))) {
            tags.add("date");
            tags.add("formal");
            tags.add("classic");
        }

        return tags;
    }

    private List<String> colorValues(String value) {
        List<String> paletteValues = ClothingColorPalette.values(value);
        if (!paletteValues.isEmpty()) {
            return paletteValues;
        }

        String normalized = normalize(value);
        return StringUtils.hasText(normalized) ? List.of(normalized) : List.of();
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
