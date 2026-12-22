package modules.payment.repository;

import java.util.UUID;
import modules.payment.entity.PaymentTransactionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentTransactionRepository extends JpaRepository<PaymentTransactionEntity, UUID> {

    boolean existsByImpUid(String impUid);

    boolean existsByMerchantUid(String merchantUid);
}
