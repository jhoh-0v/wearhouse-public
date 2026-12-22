package modules.payment.dto;

import java.math.BigDecimal;

public record PaymentSessionData(
    String merchantUid,
    String pgProvider,
    BigDecimal amount,
    String currency,
    String itemName
) {
}
