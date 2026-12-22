package modules.user.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum UserAccountVisibility {
    PUBLIC("public"),
    PRIVATE("private");

    private final String apiValue;

    UserAccountVisibility(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static UserAccountVisibility fromApiValue(String value) {
        for (UserAccountVisibility visibility : values()) {
            if (visibility.apiValue.equalsIgnoreCase(value)) {
                return visibility;
            }
        }
        throw new IllegalArgumentException("Unsupported account visibility: " + value);
    }
}
