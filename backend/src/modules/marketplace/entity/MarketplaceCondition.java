package modules.marketplace.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum MarketplaceCondition {
    NEW("new"),
    LIKE_NEW("like_new"),
    GOOD("good"),
    FAIR("fair"),
    WORN("worn");

    private final String apiValue;

    MarketplaceCondition(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static MarketplaceCondition fromApiValue(String value) {
        for (MarketplaceCondition condition : values()) {
            if (condition.apiValue.equalsIgnoreCase(value)) {
                return condition;
            }
        }

        throw new IllegalArgumentException("Unsupported marketplace condition: " + value);
    }
}
