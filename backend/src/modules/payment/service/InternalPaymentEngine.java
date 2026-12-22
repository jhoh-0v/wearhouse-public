package modules.payment.service;

import com.wearhouse.backend.config.ApiException;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import modules.payment.entity.OrderEntity;
import modules.payment.entity.WalletLedgerEntryEntity;
import modules.payment.repository.WalletLedgerRepository;
import modules.user.entity.UserEntity;
import modules.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class InternalPaymentEngine implements PaymentGatewayClient {

    public static final String PROVIDER = "whpay";
    private static final int MAX_PIN_ATTEMPTS = 5;
    private static final Duration PIN_LOCK_DURATION = Duration.ofMinutes(15);

    private final UserRepository userRepository;
    private final WalletLedgerRepository walletLedgerRepository;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    public InternalPaymentEngine(UserRepository userRepository, WalletLedgerRepository walletLedgerRepository) {
        this.userRepository = userRepository;
        this.walletLedgerRepository = walletLedgerRepository;
    }

    @Override
    public void verifyPayment(
        UserEntity buyer,
        OrderEntity order,
        String impUid,
        String merchantUid,
        String pgProvider,
        String paymentPin
    ) {
        if (!PROVIDER.equals(pgProvider)) {
            throw new ApiException(
                "PAYMENT_VERIFICATION_FAILED",
                "Payment provider is not supported for internal WH Pay.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (!merchantUid.equals("whpay_" + order.getId())) {
            throw new ApiException(
                "PAYMENT_VERIFICATION_FAILED",
                "Payment verification failed or paid amount does not match the order amount.",
                HttpStatus.BAD_REQUEST
            );
        }

        UserEntity lockedBuyer = userRepository.findByIdForPaymentUpdate(buyer.getId())
            .orElseThrow(() -> new ApiException(
                "ORDER_NOT_FOUND",
                "Buyer user does not exist for the requested order.",
                HttpStatus.INTERNAL_SERVER_ERROR
            ));

        if (lockedBuyer.getPaymentPin() == null) {
            throw new ApiException(
                "PAYMENT_PIN_REQUIRED",
                "Payment PIN must be set before using WH Pay.",
                HttpStatus.PRECONDITION_REQUIRED
            );
        }

        Instant now = Instant.now();
        if (isLocked(lockedBuyer, now)) {
            throw new ApiException(
                "PAYMENT_PIN_INVALID",
                "Payment PIN is invalid.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (paymentPin == null || !paymentPin.matches("^\\d{6}$")) {
            registerFailedPinAttempt(lockedBuyer, now);
            throw new ApiException(
                "PAYMENT_PIN_INVALID",
                "Payment PIN is invalid.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (!passwordEncoder.matches(paymentPin, lockedBuyer.getPaymentPin())) {
            registerFailedPinAttempt(lockedBuyer, now);
            throw new ApiException(
                "PAYMENT_PIN_INVALID",
                "Payment PIN is invalid.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (lockedBuyer.getVirtualBalance().compareTo(order.getTotalAmount()) < 0) {
            throw new ApiException(
                "PAYMENT_INSUFFICIENT_FUNDS",
                "Insufficient WH Pay balance.",
                HttpStatus.PAYMENT_REQUIRED
            );
        }

        BigDecimal buyerBefore = lockedBuyer.getVirtualBalance();
        UserEntity seller = userRepository.findById(order.getSellerId())
            .orElseThrow(() -> new ApiException(
                "ORDER_NOT_FOUND",
                "Seller user does not exist for the requested order.",
                HttpStatus.INTERNAL_SERVER_ERROR
            ));
        BigDecimal sellerBefore = seller.getVirtualBalance();

        lockedBuyer.setVirtualBalance(buyerBefore.subtract(order.getTotalAmount()));
        lockedBuyer.setPinFailCount(0);
        lockedBuyer.setLockedUntil(null);
        lockedBuyer.setUpdatedAt(now);
        userRepository.save(lockedBuyer);

        seller.setVirtualBalance(sellerBefore.add(order.getTotalAmount()));
        seller.setUpdatedAt(now);
        userRepository.save(seller);

        walletLedgerRepository.save(ledgerEntry(
            lockedBuyer.getId(),
            "payment",
            "debit",
            order.getTotalAmount(),
            buyerBefore,
            lockedBuyer.getVirtualBalance(),
            order.getId(),
            now
        ));
        walletLedgerRepository.save(ledgerEntry(
            seller.getId(),
            "payment",
            "credit",
            order.getTotalAmount(),
            sellerBefore,
            seller.getVirtualBalance(),
            order.getId(),
            now
        ));
    }

    private boolean isLocked(UserEntity buyer, Instant now) {
        if (buyer.getLockedUntil() == null) {
            return false;
        }

        return buyer.getLockedUntil().isAfter(now);
    }

    private void registerFailedPinAttempt(UserEntity buyer, Instant now) {
        int failCount = buyer.getPinFailCount() == null ? 0 : buyer.getPinFailCount();
        failCount++;
        buyer.setPinFailCount(failCount);
        buyer.setUpdatedAt(now);

        if (failCount >= MAX_PIN_ATTEMPTS) {
            buyer.setLockedUntil(now.plus(PIN_LOCK_DURATION));
        }

        userRepository.save(buyer);
    }

    private WalletLedgerEntryEntity ledgerEntry(
        java.util.UUID userId,
        String eventType,
        String direction,
        BigDecimal amount,
        BigDecimal balanceBefore,
        BigDecimal balanceAfter,
        java.util.UUID orderId,
        Instant createdAt
    ) {
        WalletLedgerEntryEntity entry = new WalletLedgerEntryEntity();
        entry.setId(java.util.UUID.randomUUID());
        entry.setUserId(userId);
        entry.setEventType(eventType);
        entry.setDirection(direction);
        entry.setAmount(amount);
        entry.setBalanceBefore(balanceBefore);
        entry.setBalanceAfter(balanceAfter);
        entry.setOrderId(orderId);
        entry.setCreatedAt(createdAt);
        return entry;
    }
}
