package modules.payment.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record WalletLedgerEntryResponseData(
    UUID id,
    UUID userId,
    String eventType,
    String direction,
    BigDecimal amount,
    BigDecimal balanceBefore,
    BigDecimal balanceAfter,
    UUID orderId,
    Instant createdAt
) {
}
