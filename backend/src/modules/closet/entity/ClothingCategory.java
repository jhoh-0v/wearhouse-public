package modules.closet.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum ClothingCategory {
    TOP("top"),
    BOTTOM("bottom"),
    OUTERWEAR("outerwear"),
    DRESS("dress"),
    SHOES("shoes"),
    BOOTS("boots"),
    BAG("bag"),
    ACCESSORY("accessory");

    private final String apiValue;

    ClothingCategory(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static ClothingCategory fromApiValue(String value) {
        for (ClothingCategory category : values()) {
            if (category.apiValue.equalsIgnoreCase(value)) {
                return category;
            }
        }

        throw new IllegalArgumentException("Unsupported clothing category: " + value);
    }
}
