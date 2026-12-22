package modules.payment.dto;

public record VerifyPaymentResponseData(
    OrderResponseData order,
    PaymentTransactionResponseData paymentTransaction
) {
}
