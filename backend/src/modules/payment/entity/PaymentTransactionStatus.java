package modules.payment.entity;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum PaymentTransactionStatus {
    SUCCESS("success"),
    FAILED("failed"),
    REFUNDED("refunded");

    private final String apiValue;

    PaymentTransactionStatus(String apiValue) {
        this.apiValue = apiValue;
    }

    @JsonValue
    public String getApiValue() {
        return apiValue;
    }

    @JsonCreator
    public static PaymentTransactionStatus fromApiValue(String value) {
        for (PaymentTransactionStatus status : values()) {
            if (status.apiValue.equalsIgnoreCase(value)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Unsupported payment transaction status: " + value);
    }
}
