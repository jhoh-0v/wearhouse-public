package modules.closet.support;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

public final class ClothingColorPalette {

    public static final List<NamedColor> COLORS = List.of(
        new NamedColor("white", 250, 250, 248),
        new NamedColor("ivory", 250, 247, 224),
        new NamedColor("gray", 202, 202, 202),
        new NamedColor("charcoal", 74, 74, 74),
        new NamedColor("black", 18, 18, 18),
        new NamedColor("light_pink", 255, 210, 225),
        new NamedColor("pink", 246, 92, 160),
        new NamedColor("rose", 214, 105, 128),
        new NamedColor("mauve", 176, 118, 140),
        new NamedColor("peach", 255, 181, 138),
        new NamedColor("coral", 244, 105, 93),
        new NamedColor("light_blue", 202, 222, 248),
        new NamedColor("blue", 64, 96, 238),
        new NamedColor("navy", 25, 49, 132),
        new NamedColor("beige", 230, 212, 176),
        new NamedColor("brown", 145, 90, 48),
        new NamedColor("mint", 184, 220, 204),
        new NamedColor("green", 32, 185, 98),
        new NamedColor("khaki", 100, 128, 104),
        new NamedColor("red", 235, 37, 42),
        new NamedColor("burgundy", 150, 30, 42),
        new NamedColor("yellow", 250, 210, 40),
        new NamedColor("purple", 145, 65, 210),
        new NamedColor("orange", 245, 151, 32),
        new NamedColor("silver", 226, 226, 226),
        new NamedColor("gold", 226, 188, 83)
    );

    private static final Set<String> COLOR_NAMES = COLORS.stream()
        .map(NamedColor::name)
        .collect(Collectors.toUnmodifiableSet());

    private ClothingColorPalette() {
    }

    public static String normalize(String value) {
        if (value == null) {
            return null;
        }

        return String.join(",", values(value));
    }

    public static boolean contains(String value) {
        List<String> normalizedValues = values(value);
        return !normalizedValues.isEmpty() && COLOR_NAMES.containsAll(normalizedValues);
    }

    public static List<String> values(String value) {
        if (value == null) {
            return List.of();
        }

        return Arrays.stream(value.split(","))
            .map(ClothingColorPalette::normalizeToken)
            .filter(token -> !token.isBlank())
            .collect(Collectors.collectingAndThen(
                Collectors.toCollection(LinkedHashSet::new),
                List::copyOf
            ));
    }

    private static String normalizeToken(String value) {
        return value.trim()
            .toLowerCase(Locale.ROOT)
            .replaceAll("[\\s-]+", "_");
    }

    public record NamedColor(String name, int red, int green, int blue) {
        public int distanceTo(int otherRed, int otherGreen, int otherBlue) {
            int redDelta = red - otherRed;
            int greenDelta = green - otherGreen;
            int blueDelta = blue - otherBlue;
            return redDelta * redDelta + greenDelta * greenDelta + blueDelta * blueDelta;
        }
    }
}
