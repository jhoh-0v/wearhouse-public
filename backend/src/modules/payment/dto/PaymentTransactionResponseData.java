package modules.payment.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import modules.payment.entity.PaymentTransactionStatus;

public record PaymentTransactionResponseData(
    UUID id,
    UUID orderId,
    String impUid,
    String merchantUid,
    String pgProvider,
    BigDecimal amount,
    PaymentTransactionStatus status,
    Instant createdAt
) {
}
