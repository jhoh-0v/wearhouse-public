package modules.payment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.wearhouse.backend.config.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import modules.payment.entity.OrderEntity;
import modules.payment.entity.OrderStatus;
import modules.payment.repository.WalletLedgerRepository;
import modules.user.entity.UserEntity;
import modules.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

class InternalPaymentEngineTest {

    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private UserRepository userRepository;
    private WalletLedgerRepository walletLedgerRepository;
    private InternalPaymentEngine engine;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        walletLedgerRepository = mock(WalletLedgerRepository.class);
        engine = new InternalPaymentEngine(userRepository, walletLedgerRepository);
    }

    @Test
    void locksBuyerAfterRepeatedInvalidPins() {
        UserEntity buyer = createBuyer("111111");
        buyer.setPinFailCount(4);
        buyer.setLockedUntil(null);
        OrderEntity order = createOrder(buyer.getId(), UUID.randomUUID(), new BigDecimal("5000"));
        when(userRepository.findByIdForPaymentUpdate(buyer.getId())).thenReturn(Optional.of(buyer));

        ApiException exception = (ApiException) org.junit.jupiter.api.Assertions.assertThrows(
            RuntimeException.class,
            () -> engine.verifyPayment(buyer, order, "imp-1", "whpay_" + order.getId(), "whpay", "222222")
        );

        assertThat(exception.getErrorCode()).isEqualTo("PAYMENT_PIN_INVALID");
        assertThat(buyer.getPinFailCount()).isEqualTo(5);
        assertThat(buyer.getLockedUntil()).isNotNull();
        verify(userRepository).save(buyer);
    }

    @Test
    void resetsPinFailuresAndUpdatesBalancesOnSuccess() {
        UserEntity buyer = createBuyer("123456");
        buyer.setVirtualBalance(new BigDecimal("10000"));
        buyer.setPinFailCount(2);
        buyer.setLockedUntil(Instant.now().minusSeconds(60));

        UserEntity seller = new UserEntity();
        seller.setId(UUID.randomUUID());
        seller.setVirtualBalance(new BigDecimal("2500"));

        OrderEntity order = createOrder(buyer.getId(), seller.getId(), new BigDecimal("3000"));

        when(userRepository.findByIdForPaymentUpdate(buyer.getId())).thenReturn(Optional.of(buyer));
        when(userRepository.findById(seller.getId())).thenReturn(Optional.of(seller));

        engine.verifyPayment(buyer, order, "imp-1", "whpay_" + order.getId(), "whpay", "123456");

        assertThat(buyer.getVirtualBalance()).isEqualByComparingTo("7000");
        assertThat(seller.getVirtualBalance()).isEqualByComparingTo("5500");
        assertThat(buyer.getPinFailCount()).isZero();
        assertThat(buyer.getLockedUntil()).isNull();
        verify(userRepository).save(buyer);
        verify(userRepository).save(seller);
    }

    private UserEntity createBuyer(String pin) {
        UserEntity buyer = new UserEntity();
        buyer.setId(UUID.randomUUID());
        buyer.setPaymentPin(passwordEncoder.encode(pin));
        buyer.setVirtualBalance(BigDecimal.ZERO);
        buyer.setCreatedAt(Instant.parse("2025-01-01T00:00:00Z"));
        buyer.setUpdatedAt(Instant.parse("2025-01-01T00:00:00Z"));
        return buyer;
    }

    private OrderEntity createOrder(UUID buyerId, UUID sellerId, BigDecimal totalAmount) {
        OrderEntity order = new OrderEntity();
        order.setId(UUID.randomUUID());
        order.setBuyerId(buyerId);
        order.setSellerId(sellerId);
        order.setTotalAmount(totalAmount);
        order.setStatus(OrderStatus.PENDING);
        return order;
    }
}
