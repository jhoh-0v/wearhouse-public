package modules.payment.dto;

import java.math.BigDecimal;

public record RechargeWalletResponseData(
    BigDecimal virtualBalance
) {
}
