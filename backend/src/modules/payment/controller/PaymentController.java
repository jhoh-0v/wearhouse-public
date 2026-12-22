package modules.payment.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.payment.dto.CancelPaymentRequest;
import modules.payment.dto.CancelPaymentResponseData;
import modules.payment.dto.CreatePaymentOrderRequest;
import modules.payment.dto.CreatePaymentOrderResponseData;
import modules.payment.dto.DataResponse;
import modules.payment.dto.OrderResponseData;
import modules.payment.dto.PaginatedResponse;
import modules.payment.dto.RechargeWalletRequest;
import modules.payment.dto.RechargeWalletResponseData;
import modules.payment.dto.VerifyPaymentRequest;
import modules.payment.dto.VerifyPaymentResponseData;
import modules.payment.dto.WalletLedgerEntryResponseData;
import modules.payment.service.PaymentService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/payment")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    @PostMapping("/orders")
    public DataResponse<CreatePaymentOrderResponseData> createOrder(
        @Valid @RequestBody CreatePaymentOrderRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(paymentService.createOrder(authenticatedUserId, request));
    }

    @GetMapping("/orders")
    public PaginatedResponse<OrderResponseData> getOrders(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return paymentService.listOrders(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/wallet-ledger")
    public PaginatedResponse<WalletLedgerEntryResponseData> getWalletLedger(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return paymentService.listWalletLedger(authenticatedUserId, page, pageSize);
    }

    @PostMapping("/verify")
    public DataResponse<VerifyPaymentResponseData> verifyPayment(
        @Valid @RequestBody VerifyPaymentRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(paymentService.verifyPayment(authenticatedUserId, request));
    }

    @PostMapping("/recharge")
    public DataResponse<RechargeWalletResponseData> rechargeWallet(
        @Valid @RequestBody RechargeWalletRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(paymentService.rechargeWallet(authenticatedUserId, request));
    }

    @PostMapping("/cancel")
    public DataResponse<CancelPaymentResponseData> cancelOrder(
        @Valid @RequestBody CancelPaymentRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(paymentService.cancelOrder(authenticatedUserId, request));
    }
}
