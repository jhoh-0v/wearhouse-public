package modules.payment.repository;

import java.util.UUID;
import modules.payment.entity.OrderEntity;
import modules.payment.entity.OrderStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderRepository extends JpaRepository<OrderEntity, UUID> {

    boolean existsByItemIdAndBuyerIdAndStatus(UUID itemId, UUID buyerId, OrderStatus status);

    Page<OrderEntity> findByBuyerIdOrSellerId(UUID buyerId, UUID sellerId, Pageable pageable);
}
