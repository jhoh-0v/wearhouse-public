package modules.closet.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum ClothingSeason {
    SPRING("spring"),
    SUMMER("summer"),
    FALL("fall"),
    WINTER("winter"),
    ALL_SEASON("all_season");

    private final String apiValue;

    ClothingSeason(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static ClothingSeason fromApiValue(String value) {
        for (ClothingSeason season : values()) {
            if (season.apiValue.equalsIgnoreCase(value)) {
                return season;
            }
        }

        throw new IllegalArgumentException("Unsupported clothing season: " + value);
    }
}
