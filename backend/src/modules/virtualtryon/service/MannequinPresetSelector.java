package modules.virtualtryon.service;

import com.wearhouse.backend.config.VirtualTryOnGenerationProperties;
import java.nio.file.Path;
import java.util.Arrays;
import modules.user.dto.UserResponseData;
import modules.user.entity.UserGender;
import modules.virtualtryon.service.VirtualTryOnGenerationInput.MannequinPreset;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class MannequinPresetSelector {

    private static final int[] MALE_HEIGHT_BUCKETS = {160, 170, 180, 190};
    private static final int[] FEMALE_HEIGHT_BUCKETS = {140, 150, 160, 170};

    private final VirtualTryOnGenerationProperties properties;

    public MannequinPresetSelector(VirtualTryOnGenerationProperties properties) {
        this.properties = properties;
    }

    public MannequinPreset select(UserResponseData user) {
        if (user == null) {
            return neutralPreset();
        }

        UserGender userGender = user.gender() == null ? UserGender.prefer_not_to_say : user.gender();
        String gender = switch (userGender) {
            case female -> "female";
            case male -> "male";
            case other, prefer_not_to_say -> "neutral";
        };
        String build = buildLabel(user.heightCm(), user.weightKg());
        String height = heightLabel(user.heightCm());
        String imageSource = resolveImageSource(userGender, user.heightCm(), build);

        String presetKey = "%s_%s_%s".formatted(gender, height, build);
        String description = "Use a %s full-body mannequin with %s height and %s build, based on the authenticated user's saved profile."
            .formatted(genderDescription(userGender), height, build);

        return new MannequinPreset(presetKey, description, imageSource);
    }

    private MannequinPreset neutralPreset() {
        return new MannequinPreset(
            "neutral_average_average",
            "Use a neutral full-body mannequin with average height and average build."
        );
    }

    private String genderDescription(UserGender gender) {
        if (gender == UserGender.female) {
            return "female";
        }

        if (gender == UserGender.male) {
            return "male";
        }

        return "gender-neutral";
    }

    private String heightLabel(Integer heightCm) {
        if (heightCm == null) {
            return "average";
        }

        if (heightCm < 165) {
            return "short";
        }

        if (heightCm > 180) {
            return "tall";
        }

        return "average";
    }

    private String buildLabel(Integer heightCm, Integer weightKg) {
        if (heightCm == null || weightKg == null) {
            return "average";
        }

        double heightMeters = heightCm / 100.0d;
        double bmi = weightKg / (heightMeters * heightMeters);

        if (bmi < 20.0d) {
            return "slim";
        }

        if (bmi >= 25.0d) {
            return "broad";
        }

        return "average";
    }

    private String resolveImageSource(UserGender gender, Integer heightCm, String build) {
        if (!StringUtils.hasText(properties.getMannequinImageRoot())) {
            return null;
        }

        if (gender != UserGender.male && gender != UserGender.female) {
            return null;
        }

        String folder = gender == UserGender.male ? "남" : "여";
        String filenamePrefix = gender == UserGender.male ? "남자" : "여자";
        int heightBucket = nearestHeightBucket(gender, heightCm);
        int variant = switch (build) {
            case "slim" -> 1;
            case "broad" -> 3;
            default -> 2;
        };

        return Path.of(
            properties.getMannequinImageRoot(),
            folder,
            "%s %d %d.png".formatted(filenamePrefix, heightBucket, variant)
        ).toUri().toString();
    }

    private int nearestHeightBucket(UserGender gender, Integer heightCm) {
        int[] buckets = gender == UserGender.male ? MALE_HEIGHT_BUCKETS : FEMALE_HEIGHT_BUCKETS;
        int targetHeight = heightCm == null
            ? buckets[buckets.length / 2]
            : heightCm;

        return Arrays.stream(buckets)
            .boxed()
            .min((left, right) -> Integer.compare(
                Math.abs(left - targetHeight),
                Math.abs(right - targetHeight)
            ))
            .orElse(targetHeight);
    }
}
