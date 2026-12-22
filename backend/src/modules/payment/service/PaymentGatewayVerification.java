package modules.payment.service;

import java.math.BigDecimal;

public record PaymentGatewayVerification(
    String impUid,
    String merchantUid,
    String pgProvider,
    BigDecimal amount
) {
}
