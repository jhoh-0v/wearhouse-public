package modules.marketplace.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum MarketplaceStatus {
    DRAFT("draft"),
    ACTIVE("active"),
    RESERVED("reserved"),
    SOLD("sold"),
    REMOVED("removed");

    private final String apiValue;

    MarketplaceStatus(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static MarketplaceStatus fromApiValue(String value) {
        for (MarketplaceStatus status : values()) {
            if (status.apiValue.equalsIgnoreCase(value)) {
                return status;
            }
        }

        throw new IllegalArgumentException("Unsupported marketplace status: " + value);
    }
}
