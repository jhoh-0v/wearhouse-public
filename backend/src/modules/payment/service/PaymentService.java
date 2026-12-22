package modules.payment.service;

import com.wearhouse.backend.config.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.marketplace.entity.MarketplaceStatus;
import modules.marketplace.service.MarketplaceService;
import modules.payment.dto.CancelPaymentRequest;
import modules.payment.dto.CancelPaymentResponseData;
import modules.payment.dto.CreatePaymentOrderRequest;
import modules.payment.dto.CreatePaymentOrderResponseData;
import modules.payment.dto.PaymentSessionData;
import modules.payment.dto.PaginatedResponse;
import modules.payment.dto.PaginationData;
import modules.payment.dto.RechargeWalletRequest;
import modules.payment.dto.RechargeWalletResponseData;
import modules.payment.dto.VerifyPaymentRequest;
import modules.payment.dto.VerifyPaymentResponseData;
import modules.payment.dto.OrderResponseData;
import modules.payment.dto.WalletLedgerEntryResponseData;
import modules.payment.entity.OrderEntity;
import modules.payment.entity.OrderStatus;
import modules.payment.entity.PaymentTransactionEntity;
import modules.payment.entity.WalletLedgerEntryEntity;
import modules.payment.mapper.PaymentMapper;
import modules.payment.repository.OrderRepository;
import modules.payment.repository.PaymentTransactionRepository;
import modules.payment.repository.WalletLedgerRepository;
import modules.payment.service.PaymentGatewayClient;
import modules.reference.service.ReferenceValidationService;
import modules.user.entity.UserEntity;
import modules.user.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PaymentService {

    private static final String INTERNAL_PG_PROVIDER = "whpay";

    private final OrderRepository orderRepository;
    private final PaymentTransactionRepository paymentTransactionRepository;
    private final ReferenceValidationService referenceValidationService;
    private final MarketplaceService marketplaceService;
    private final PaymentGatewayClient paymentGatewayClient;
    private final UserRepository userRepository;
    private final WalletLedgerRepository walletLedgerRepository;
    private final PaymentMapper paymentMapper;

    public PaymentService(
        OrderRepository orderRepository,
        PaymentTransactionRepository paymentTransactionRepository,
        ReferenceValidationService referenceValidationService,
        MarketplaceService marketplaceService,
        PaymentGatewayClient paymentGatewayClient,
        UserRepository userRepository,
        WalletLedgerRepository walletLedgerRepository,
        PaymentMapper paymentMapper
    ) {
        this.orderRepository = orderRepository;
        this.paymentTransactionRepository = paymentTransactionRepository;
        this.referenceValidationService = referenceValidationService;
        this.marketplaceService = marketplaceService;
        this.paymentGatewayClient = paymentGatewayClient;
        this.userRepository = userRepository;
        this.walletLedgerRepository = walletLedgerRepository;
        this.paymentMapper = paymentMapper;
    }

    @Transactional
    public CreatePaymentOrderResponseData createOrder(UUID authenticatedUserId, CreatePaymentOrderRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        UserEntity buyer = userRepository.findById(authenticatedUserId)
            .orElseThrow(() -> new ApiException(
                "USER_NOT_FOUND",
                "The requested user does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (buyer.getPaymentPin() == null || buyer.getPaymentPin().isBlank()) {
            throw new ApiException(
                "PAYMENT_PIN_REQUIRED",
                "Payment PIN must be set before using WH Pay.",
                HttpStatus.PRECONDITION_REQUIRED
            );
        }

        MarketplaceItemEntity item = marketplaceService.requireMarketplaceItemForPayment(request.getItemId());
        if (item.getStatus() != MarketplaceStatus.ACTIVE) {
            throw new ApiException(
                "MARKETPLACE_ITEM_NOT_ACTIVE",
                "Listing is not active.",
                HttpStatus.CONFLICT
            );
        }
        if (item.getSellerUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "MARKETPLACE_ITEM_ACCESS_DENIED",
                "Seller cannot buy their own listing.",
                HttpStatus.FORBIDDEN
            );
        }

        if (!INTERNAL_PG_PROVIDER.equals(request.getPgProvider())) {
            throw new ApiException(
                "INVALID_REQUEST",
                "Unsupported payment provider. Use internal WH Pay.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (orderRepository.existsByItemIdAndBuyerIdAndStatus(item.getId(), authenticatedUserId, OrderStatus.PENDING)) {
            throw new ApiException(
                "INVALID_PAYMENT_STATUS",
                "A pending WH Pay order already exists for this item.",
                HttpStatus.CONFLICT
            );
        }

        Instant now = Instant.now();
        OrderEntity order = orderRepository.save(paymentMapper.toNewOrder(authenticatedUserId, item, now));
        PaymentSessionData session = new PaymentSessionData(
            merchantUid(order.getId()),
            INTERNAL_PG_PROVIDER,
            order.getTotalAmount(),
            item.getCurrency(),
            item.getTitle()
        );

        return new CreatePaymentOrderResponseData(paymentMapper.toOrderResponse(order), session);
    }

    public PaginatedResponse<OrderResponseData> listOrders(UUID authenticatedUserId, int page, int pageSize) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<OrderEntity> resultPage = orderRepository.findByBuyerIdOrSellerId(
            authenticatedUserId,
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );
        List<OrderResponseData> items = resultPage.getContent()
            .stream()
            .map(paymentMapper::toOrderResponse)
            .toList();

        return new PaginatedResponse<>(
            items,
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    public PaginatedResponse<WalletLedgerEntryResponseData> listWalletLedger(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<WalletLedgerEntryEntity> resultPage = walletLedgerRepository.findByUserId(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );
        List<WalletLedgerEntryResponseData> items = resultPage.getContent()
            .stream()
            .map(paymentMapper::toWalletLedgerEntryResponse)
            .toList();

        return new PaginatedResponse<>(
            items,
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    @Transactional
    public VerifyPaymentResponseData verifyPayment(UUID authenticatedUserId, VerifyPaymentRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        OrderEntity order = requireOrder(request.getOrderId());
        validateBuyer(authenticatedUserId, order);
        if (order.getStatus() != OrderStatus.PENDING) {
            throw invalidPaymentStatus();
        }
        if (!merchantUid(order.getId()).equals(request.getMerchantUid())) {
            throw paymentVerificationFailed();
        }
        if (!INTERNAL_PG_PROVIDER.equals(request.getPgProvider())) {
            throw paymentVerificationFailed();
        }
        if (paymentTransactionRepository.existsByImpUid(request.getImpUid())
            || paymentTransactionRepository.existsByMerchantUid(request.getMerchantUid())) {
            throw invalidPaymentStatus();
        }

        MarketplaceItemEntity item = marketplaceService.requireMarketplaceItemForPayment(order.getItemId());
        if (item.getStatus() != MarketplaceStatus.ACTIVE) {
            throw new ApiException(
                "PAYMENT_ITEM_ALREADY_SOLD",
                "The marketplace item is no longer available for purchase.",
                HttpStatus.CONFLICT
            );
        }

        UserEntity buyer = userRepository.findById(order.getBuyerId())
            .orElseThrow(() -> new ApiException(
                "ORDER_NOT_FOUND",
                "Buyer user does not exist for the requested order.",
                HttpStatus.INTERNAL_SERVER_ERROR
            ));

        paymentGatewayClient.verifyPayment(
            buyer,
            order,
            request.getImpUid(),
            request.getMerchantUid(),
            request.getPgProvider(),
            request.getPaymentPin()
        );

        Instant now = Instant.now();
        order.setStatus(OrderStatus.PAID);
        order.setUpdatedAt(now);
        OrderEntity savedOrder = orderRepository.save(order);
        marketplaceService.markSoldAfterVerifiedPayment(order.getItemId(), now);

        PaymentTransactionEntity transaction = paymentTransactionRepository.save(
            paymentMapper.toSuccessTransaction(
                savedOrder,
                request.getImpUid(),
                request.getMerchantUid(),
                request.getPgProvider(),
                now
            )
        );

        return new VerifyPaymentResponseData(
            paymentMapper.toOrderResponse(savedOrder),
            paymentMapper.toPaymentTransactionResponse(transaction)
        );
    }

    @Transactional
    public RechargeWalletResponseData rechargeWallet(UUID authenticatedUserId, RechargeWalletRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        UserEntity user = userRepository.findById(authenticatedUserId)
            .orElseThrow(() -> new ApiException(
                "USER_NOT_FOUND",
                "The requested user does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (request.getAmount() == null || request.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(
                "INVALID_REQUEST",
                "Recharge amount must be a positive value.",
                HttpStatus.BAD_REQUEST
            );
        }

        BigDecimal before = user.getVirtualBalance();
        Instant now = Instant.now();
        user.setVirtualBalance(before.add(request.getAmount()));
        user.setUpdatedAt(now);
        UserEntity savedUser = userRepository.save(user);

        walletLedgerRepository.save(newWalletLedgerEntry(
            savedUser.getId(),
            "wallet_recharge",
            "credit",
            request.getAmount(),
            before,
            savedUser.getVirtualBalance(),
            null,
            now
        ));

        return new RechargeWalletResponseData(savedUser.getVirtualBalance());
    }

    @Transactional
    public CancelPaymentResponseData cancelOrder(UUID authenticatedUserId, CancelPaymentRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        OrderEntity order = requireOrder(request.getOrderId());
        validateBuyer(authenticatedUserId, order);
        if (order.getStatus() != OrderStatus.PENDING) {
            throw invalidPaymentStatus();
        }

        order.setStatus(OrderStatus.CANCELLED);
        order.setUpdatedAt(Instant.now());
        return new CancelPaymentResponseData(paymentMapper.toOrderResponse(orderRepository.save(order)));
    }

    private OrderEntity requireOrder(UUID orderId) {
        return orderRepository.findById(orderId)
            .orElseThrow(() -> new ApiException(
                "ORDER_NOT_FOUND",
                "Requested order does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }

    private void validateBuyer(UUID authenticatedUserId, OrderEntity order) {
        if (!order.getBuyerId().equals(authenticatedUserId)) {
            throw new ApiException(
                "INVALID_PAYMENT_STATUS",
                "Payment operation is not valid for the current order or transaction status.",
                HttpStatus.FORBIDDEN
            );
        }
    }

    private String merchantUid(UUID orderId) {
        return "whpay_" + orderId;
    }

    private WalletLedgerEntryEntity newWalletLedgerEntry(
        UUID userId,
        String eventType,
        String direction,
        BigDecimal amount,
        BigDecimal balanceBefore,
        BigDecimal balanceAfter,
        UUID orderId,
        Instant createdAt
    ) {
        WalletLedgerEntryEntity entry = new WalletLedgerEntryEntity();
        entry.setId(UUID.randomUUID());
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

    private ApiException paymentVerificationFailed() {
        return new ApiException(
            "PAYMENT_VERIFICATION_FAILED",
            "Payment verification failed or paid amount does not match the order amount.",
            HttpStatus.BAD_REQUEST
        );
    }

    private ApiException invalidPaymentStatus() {
        return new ApiException(
            "INVALID_PAYMENT_STATUS",
            "Payment operation is not valid for the current order or transaction status.",
            HttpStatus.CONFLICT
        );
    }
}
