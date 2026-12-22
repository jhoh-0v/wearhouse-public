package modules.virtualtryon.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import modules.user.dto.UserResponseData;
import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserAgeGroup;
import modules.user.entity.UserGender;
import org.junit.jupiter.api.Test;

class MannequinPresetSelectorTest {

    private final VirtualTryOnGenerationProperties properties = new VirtualTryOnGenerationProperties();
    private final MannequinPresetSelector selector = new MannequinPresetSelector(properties);

    @Test
    void selectUsesProfileGenderHeightAndWeightForPreset() {
        Path mannequinRoot = Path.of("test-mannequins").toAbsolutePath().normalize();
        properties.setMannequinImageRoot(mannequinRoot.toString());
        UserResponseData user = user(UserGender.male, 182, 88);

        VirtualTryOnGenerationInput.MannequinPreset preset = selector.select(user);

        assertThat(preset.presetKey()).isEqualTo("male_tall_broad");
        assertThat(preset.description()).contains("male", "tall", "broad");
        assertThat(Path.of(URI.create(preset.imageSource())))
            .isEqualTo(mannequinRoot.resolve(Path.of("남", "남자 180 3.png")));
    }

    @Test
    void selectFallsBackToAverageBuildWhenMeasurementsAreMissing() {
        UserResponseData user = user(UserGender.prefer_not_to_say, null, null);

        VirtualTryOnGenerationInput.MannequinPreset preset = selector.select(user);

        assertThat(preset.presetKey()).isEqualTo("neutral_average_average");
        assertThat(preset.description()).contains("gender-neutral", "average");
        assertThat(preset.imageSource()).isNull();
    }

    private UserResponseData user(UserGender gender, Integer heightCm, Integer weightKg) {
        return new UserResponseData(
            UUID.randomUUID(),
            "user@example.com",
            "user",
            "User",
            null,
            UserAccountVisibility.PUBLIC,
            gender,
            UserAgeGroup.twenties,
            heightCm,
            weightKg,
            BigDecimal.ZERO,
            Instant.parse("2025-01-01T00:00:00Z"),
            Instant.parse("2025-01-01T00:00:00Z")
        );
    }
}
