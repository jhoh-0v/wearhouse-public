package modules.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public class SetPaymentPinRequest {

    @NotBlank
    @Pattern(regexp = "^\\d{6}$")
    private String paymentPin;

    @Pattern(regexp = "^\\d{6}$")
    private String currentPaymentPin;

    public String getPaymentPin() {
        return paymentPin;
    }

    public void setPaymentPin(String paymentPin) {
        this.paymentPin = paymentPin;
    }

    public String getCurrentPaymentPin() {
        return currentPaymentPin;
    }

    public void setCurrentPaymentPin(String currentPaymentPin) {
        this.currentPaymentPin = currentPaymentPin;
    }
}
