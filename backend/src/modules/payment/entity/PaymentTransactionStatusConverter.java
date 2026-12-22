package modules.payment.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class PaymentTransactionStatusConverter
    extends LowercaseEnumAttributeConverter<PaymentTransactionStatus> {

    public PaymentTransactionStatusConverter() {
        super(PaymentTransactionStatus.class);
    }
}
