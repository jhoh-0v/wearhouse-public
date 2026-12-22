package modules.closet.service;

import com.wearhouse.backend.config.ApiException;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.support.ClothingColorPalette;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
@ConditionalOnProperty(
    name = "wearhouse.closet.analysis.provider",
    havingValue = "local",
    matchIfMissing = true
)
public class DefaultClothingAnalysisPipeline implements ClothingAnalysisPipeline {

    @Override
    public ClothingAnalysisResult analyze(
        String stableImageUrl,
        MultipartFile image,
        ClothingCategory requestedCategory,
        ClothingSeason requestedSeason
    ) {
        try {
            BufferedImage bufferedImage = ImageIO.read(new ByteArrayInputStream(image.getBytes()));
            ClothingCategory category = requestedCategory == null
                ? inferCategory(bufferedImage, image.getOriginalFilename())
                : requestedCategory;
            return new ClothingAnalysisResult(
                category,
                bufferedImage == null ? null : dominantColor(bufferedImage),
                null,
                null,
                requestedSeason == null ? inferSeasonFromFilename(image.getOriginalFilename()) : requestedSeason,
                inferStyleTags(category, image.getOriginalFilename()),
                null
            );
        } catch (Exception exception) {
            throw new ApiException(
                "CLOTHING_ITEM_INVALID_METADATA",
                "Clothing metadata failed validation.",
                HttpStatus.BAD_REQUEST
            );
        }
    }

    private ClothingCategory inferCategory(BufferedImage image, String originalFilename) {
        ClothingCategory filenameCategory = inferCategoryFromFilename(originalFilename);
        if (filenameCategory != null) {
            return filenameCategory;
        }

        if (image == null || image.getWidth() <= 0 || image.getHeight() <= 0) {
            return null;
        }

        double aspectRatio = (double) image.getWidth() / (double) image.getHeight();

        if (aspectRatio <= 0.62) {
            return ClothingCategory.DRESS;
        }

        if (aspectRatio >= 1.55) {
            return ClothingCategory.ACCESSORY;
        }

        return ClothingCategory.TOP;
    }

    private ClothingCategory inferCategoryFromFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return null;
        }

        String normalized = originalFilename.toLowerCase();

        if (containsAny(normalized, "coat", "jacket", "outer", "parka", "cardigan", "blazer",
            "코트", "자켓", "재킷", "아우터", "패딩", "가디건", "블레이저")) {
            return ClothingCategory.OUTERWEAR;
        }

        if (containsAny(normalized, "pants", "jeans", "skirt", "shorts", "bottom", "trouser",
            "바지", "청바지", "데님", "스커트", "치마", "반바지", "하의")) {
            return ClothingCategory.BOTTOM;
        }

        if (containsAny(normalized, "dress", "onepiece", "one-piece", "원피스", "드레스")) {
            return ClothingCategory.DRESS;
        }

        if (containsAny(normalized, "boot", "boots", "부츠")) {
            return ClothingCategory.BOOTS;
        }

        if (containsAny(normalized, "shoe", "sneaker", "loafer", "heel", "신발", "운동화", "로퍼", "구두", "힐")) {
            return ClothingCategory.SHOES;
        }

        if (containsAny(normalized, "bag", "backpack", "pouch", "tote", "가방", "백팩", "파우치", "토트")) {
            return ClothingCategory.BAG;
        }

        if (containsAny(normalized, "accessory", "cap", "hat", "belt", "scarf", "watch", "necklace",
            "액세서리", "악세서리", "모자", "캡", "벨트", "스카프", "시계", "목걸이")) {
            return ClothingCategory.ACCESSORY;
        }

        if (containsAny(normalized, "shirt", "top", "tee", "tshirt", "t-shirt", "knit", "hoodie", "sweater",
            "셔츠", "상의", "티셔츠", "니트", "후드", "스웨터", "맨투맨")) {
            return ClothingCategory.TOP;
        }

        return null;
    }

    private ClothingSeason inferSeasonFromFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return null;
        }

        String normalized = originalFilename.toLowerCase();

        if (containsAny(normalized, "spring", "ss", "봄", "춘추")) {
            return ClothingSeason.SPRING;
        }

        if (containsAny(normalized, "summer", "hot", "여름")) {
            return ClothingSeason.SUMMER;
        }

        if (containsAny(normalized, "fall", "autumn", "fw", "가을")) {
            return ClothingSeason.FALL;
        }

        if (containsAny(normalized, "winter", "cold", "겨울")) {
            return ClothingSeason.WINTER;
        }

        if (containsAny(normalized, "all-season", "allseason", "all_season", "사계절")) {
            return ClothingSeason.ALL_SEASON;
        }

        return null;
    }

    private boolean containsAny(String value, String... tokens) {
        for (String token : tokens) {
            if (value.contains(token)) {
                return true;
            }
        }

        return false;
    }

    private String dominantColor(BufferedImage image) {
        Color background = estimateBorderColor(image);
        Map<String, Integer> paletteVotes = new HashMap<>();
        int usablePixels = 0;

        for (int y = 0; y < image.getHeight(); y++) {
            for (int x = 0; x < image.getWidth(); x++) {
                Color color = new Color(image.getRGB(x, y), true);
                if (color.getAlpha() < 32 || isSkinLike(color)) {
                    continue;
                }
                if (isNearBackground(color, background)) {
                    continue;
                }

                ClothingColorPalette.NamedColor nearestColor = nearestPaletteColor(color);
                if (nearestColor == null) {
                    continue;
                }
                paletteVotes.merge(nearestColor.name(), 1, Integer::sum);
                usablePixels++;
            }
        }

        if (usablePixels > 0 && !paletteVotes.isEmpty()) {
            List<Map.Entry<String, Integer>> rankedColors = paletteVotes.entrySet()
                .stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue(Comparator.reverseOrder()))
                .toList();
            if (hasMultipleDominantColors(rankedColors, usablePixels)) {
                return multipleDominantColorValue(rankedColors, usablePixels);
            }
            return rankedColors.getFirst().getKey();
        }

        return averageColor(image);
    }

    private String averageColor(BufferedImage image) {
        long red = 0;
        long green = 0;
        long blue = 0;
        long pixels = 0;

        for (int y = 0; y < image.getHeight(); y++) {
            for (int x = 0; x < image.getWidth(); x++) {
                Color color = new Color(image.getRGB(x, y));
                red += color.getRed();
                green += color.getGreen();
                blue += color.getBlue();
                pixels++;
            }
        }

        if (pixels == 0) {
            return null;
        }

        int avgRed = (int) (red / pixels);
        int avgGreen = (int) (green / pixels);
        int avgBlue = (int) (blue / pixels);

        return ClothingColorPalette.COLORS.stream()
            .min((left, right) -> Integer.compare(
                left.distanceTo(avgRed, avgGreen, avgBlue),
                right.distanceTo(avgRed, avgGreen, avgBlue)
            ))
            .map(ClothingColorPalette.NamedColor::name)
            .orElse(null);
    }

    private ClothingColorPalette.NamedColor nearestPaletteColor(Color color) {
        return ClothingColorPalette.COLORS.stream()
            .min((left, right) -> Integer.compare(
                left.distanceTo(color.getRed(), color.getGreen(), color.getBlue()),
                right.distanceTo(color.getRed(), color.getGreen(), color.getBlue())
            ))
            .orElse(null);
    }

    private Color estimateBorderColor(BufferedImage image) {
        long red = 0;
        long green = 0;
        long blue = 0;
        long pixels = 0;
        int maxX = image.getWidth() - 1;
        int maxY = image.getHeight() - 1;

        for (int x = 0; x < image.getWidth(); x++) {
            Color top = new Color(image.getRGB(x, 0), true);
            Color bottom = new Color(image.getRGB(x, maxY), true);
            red += top.getRed() + bottom.getRed();
            green += top.getGreen() + bottom.getGreen();
            blue += top.getBlue() + bottom.getBlue();
            pixels += 2;
        }

        for (int y = 1; y < maxY; y++) {
            Color left = new Color(image.getRGB(0, y), true);
            Color right = new Color(image.getRGB(maxX, y), true);
            red += left.getRed() + right.getRed();
            green += left.getGreen() + right.getGreen();
            blue += left.getBlue() + right.getBlue();
            pixels += 2;
        }

        if (pixels == 0) {
            return new Color(255, 255, 255);
        }
        return new Color((int) (red / pixels), (int) (green / pixels), (int) (blue / pixels));
    }

    private boolean isNearBackground(Color color, Color background) {
        int redDelta = color.getRed() - background.getRed();
        int greenDelta = color.getGreen() - background.getGreen();
        int blueDelta = color.getBlue() - background.getBlue();
        return redDelta * redDelta + greenDelta * greenDelta + blueDelta * blueDelta < 1600;
    }

    private boolean isSkinLike(Color color) {
        int red = color.getRed();
        int green = color.getGreen();
        int blue = color.getBlue();
        return red > 95
            && green > 40
            && blue > 20
            && red > green
            && green > blue
            && red - blue > 35
            && Math.max(red, Math.max(green, blue)) - Math.min(red, Math.min(green, blue)) > 15;
    }

    private boolean hasMultipleDominantColors(List<Map.Entry<String, Integer>> rankedColors, int usablePixels) {
        if (rankedColors.size() < 2) {
            return false;
        }

        double topShare = rankedColors.get(0).getValue() / (double) usablePixels;
        double secondShare = rankedColors.get(1).getValue() / (double) usablePixels;
        String topFamily = colorFamily(rankedColors.get(0).getKey());
        String secondFamily = colorFamily(rankedColors.get(1).getKey());
        return !topFamily.equals(secondFamily) && topShare < 0.62d && secondShare >= 0.24d;
    }

    private String multipleDominantColorValue(List<Map.Entry<String, Integer>> rankedColors, int usablePixels) {
        List<String> colors = rankedColors.stream()
            .filter(entry -> entry.getValue() / (double) usablePixels >= 0.18d)
            .map(Map.Entry::getKey)
            .limit(3)
            .toList();

        return colors.size() >= 2 ? String.join(",", colors) : rankedColors.getFirst().getKey();
    }

    private String colorFamily(String colorName) {
        return switch (colorName) {
            case "white", "ivory" -> "white";
            case "gray", "silver" -> "gray";
            case "black", "charcoal" -> "black";
            case "light_pink", "pink", "rose", "mauve", "peach", "coral", "red", "burgundy" -> "red";
            case "light_blue", "blue", "navy" -> "blue";
            case "mint", "green", "khaki" -> "green";
            case "beige", "brown" -> "brown";
            case "yellow", "gold", "orange" -> "yellow";
            case "purple" -> "purple";
            default -> colorName;
        };
    }

    private List<String> inferStyleTags(ClothingCategory category, String originalFilename) {
        LinkedHashSet<String> tags = new LinkedHashSet<>();
        String normalized = originalFilename == null ? "" : originalFilename.toLowerCase(Locale.ROOT);

        if (containsAny(normalized, "suit", "blazer", "slacks", "office", "business", "workwear",
            "interview", "meeting",
            "정장", "블레이저", "슬랙스", "오피스", "비즈니스", "출근", "면접", "회의")) {
            tags.add("business");
            tags.add("formal");
            tags.add("classic");
        }
        if (containsAny(normalized, "formal", "classic", "loafer", "oxford", "shirt",
            "포멀", "클래식", "로퍼", "구두", "셔츠")) {
            tags.add("formal");
            tags.add("classic");
        }
        if (containsAny(normalized, "minimal", "simple", "basic", "plain", "daily",
            "미니멀", "심플", "베이직", "무지", "데일리")) {
            tags.add("minimal");
            tags.add("casual");
        }
        if (containsAny(normalized, "hoodie", "jeans", "denim", "tee", "tshirt", "t-shirt", "casual",
            "후드", "청바지", "데님", "티셔츠", "캐주얼")) {
            tags.add("casual");
        }
        if (containsAny(normalized, "street", "cargo", "oversize", "graphic",
            "스트릿", "카고", "오버핏", "그래픽")) {
            tags.add("street");
        }
        if (containsAny(normalized, "sport", "gym", "running", "sneaker", "jersey", "training",
            "스포츠", "운동", "러닝", "운동화", "져지", "트레이닝")) {
            tags.add("sporty");
        }
        if (containsAny(normalized, "outdoor", "hiking", "parka", "windbreaker", "nylon",
            "아웃도어", "등산", "파카", "바람막이", "나일론")) {
            tags.add("outdoor");
        }
        if (containsAny(normalized, "vintage", "retro", "빈티지", "레트로")) {
            tags.add("vintage");
        }
        if (containsAny(normalized, "date", "romantic", "데이트", "로맨틱")) {
            tags.add("date");
        }

        if (tags.isEmpty() && category != null) {
            switch (category) {
                case DRESS -> {
                    tags.add("date");
                    tags.add("classic");
                }
                case OUTERWEAR, TOP, BOTTOM, SHOES, BOOTS, BAG, ACCESSORY -> tags.add("casual");
            }
        }

        return tags.stream().limit(3).toList();
    }
}
