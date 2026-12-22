package modules.payment.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import modules.payment.entity.OrderStatus;

public record OrderResponseData(
    UUID id,
    UUID itemId,
    UUID buyerId,
    UUID sellerId,
    BigDecimal totalAmount,
    OrderStatus status,
    Instant createdAt,
    Instant updatedAt
) {
}
