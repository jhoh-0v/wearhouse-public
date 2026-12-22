package modules.community.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum PostVisibility {
    PUBLIC("public"),
    PRIVATE("private");

    private final String apiValue;

    PostVisibility(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static PostVisibility fromApiValue(String value) {
        for (PostVisibility visibility : values()) {
            if (visibility.apiValue.equalsIgnoreCase(value)) {
                return visibility;
            }
        }

        throw new IllegalArgumentException("Unsupported post visibility: " + value);
    }
}
