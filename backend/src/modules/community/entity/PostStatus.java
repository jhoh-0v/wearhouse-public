package modules.community.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum PostStatus {
    ACTIVE("active"),
    ARCHIVED("archived"),
    DELETED("deleted");

    private final String apiValue;

    PostStatus(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static PostStatus fromApiValue(String value) {
        for (PostStatus status : values()) {
            if (status.apiValue.equalsIgnoreCase(value)) {
                return status;
            }
        }

        throw new IllegalArgumentException("Unsupported post status: " + value);
    }
}
