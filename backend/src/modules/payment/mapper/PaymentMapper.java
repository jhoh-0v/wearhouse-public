package modules.payment.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.payment.dto.OrderResponseData;
import modules.payment.dto.PaymentTransactionResponseData;
import modules.payment.dto.WalletLedgerEntryResponseData;
import modules.payment.entity.OrderEntity;
import modules.payment.entity.OrderStatus;
import modules.payment.entity.PaymentTransactionEntity;
import modules.payment.entity.PaymentTransactionStatus;
import modules.payment.entity.WalletLedgerEntryEntity;
import org.springframework.stereotype.Component;

@Component
public class PaymentMapper {

    public OrderEntity toNewOrder(UUID buyerId, MarketplaceItemEntity item, Instant now) {
        OrderEntity entity = new OrderEntity();
        entity.setId(UUID.randomUUID());
        entity.setItemId(item.getId());
        entity.setBuyerId(buyerId);
        entity.setSellerId(item.getSellerUserId());
        entity.setTotalAmount(item.getPrice());
        entity.setStatus(OrderStatus.PENDING);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    public PaymentTransactionEntity toSuccessTransaction(
        OrderEntity order,
        String impUid,
        String merchantUid,
        String pgProvider,
        Instant now
    ) {
        PaymentTransactionEntity entity = new PaymentTransactionEntity();
        entity.setId(UUID.randomUUID());
        entity.setOrderId(order.getId());
        entity.setImpUid(impUid);
        entity.setMerchantUid(merchantUid);
        entity.setPgProvider(pgProvider);
        entity.setAmount(order.getTotalAmount());
        entity.setStatus(PaymentTransactionStatus.SUCCESS);
        entity.setCreatedAt(now);
        return entity;
    }

    public OrderResponseData toOrderResponse(OrderEntity entity) {
        return new OrderResponseData(
            entity.getId(),
            entity.getItemId(),
            entity.getBuyerId(),
            entity.getSellerId(),
            entity.getTotalAmount(),
            entity.getStatus(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }

    public PaymentTransactionResponseData toPaymentTransactionResponse(PaymentTransactionEntity entity) {
        return new PaymentTransactionResponseData(
            entity.getId(),
            entity.getOrderId(),
            entity.getImpUid(),
            entity.getMerchantUid(),
            entity.getPgProvider(),
            entity.getAmount(),
            entity.getStatus(),
            entity.getCreatedAt()
        );
    }

    public WalletLedgerEntryResponseData toWalletLedgerEntryResponse(WalletLedgerEntryEntity entity) {
        return new WalletLedgerEntryResponseData(
            entity.getId(),
            entity.getUserId(),
            entity.getEventType(),
            entity.getDirection(),
            entity.getAmount(),
            entity.getBalanceBefore(),
            entity.getBalanceAfter(),
            entity.getOrderId(),
            entity.getCreatedAt()
        );
    }
}
