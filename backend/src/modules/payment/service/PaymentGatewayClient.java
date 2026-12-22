package modules.payment.service;

import modules.payment.entity.OrderEntity;
import modules.user.entity.UserEntity;

public interface PaymentGatewayClient {

    void verifyPayment(
        UserEntity buyer,
        OrderEntity order,
        String impUid,
        String merchantUid,
        String pgProvider,
        String paymentPin
    );
}
