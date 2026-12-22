package modules.payment.dto;

public record CreatePaymentOrderResponseData(
    OrderResponseData order,
    PaymentSessionData paymentSession
) {
}
