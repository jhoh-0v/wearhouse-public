package modules.user.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import com.wearhouse.backend.config.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Min;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import modules.user.dto.DataResponse;
import modules.user.dto.DeleteUserResponseData;
import modules.user.dto.PaginatedResponse;
import modules.user.dto.PaymentPinStatusResponseData;
import modules.user.dto.PublicUserProfileResponseData;
import modules.user.dto.SuggestedUserResponseData;
import modules.user.dto.UpdateUserProfileRequest;
import modules.user.dto.UserBlockResponseData;
import modules.user.dto.UserDashboardResponseData;
import modules.user.dto.UserResponseData;
import modules.user.dto.SetPaymentPinRequest;
import modules.user.service.UserService;
import org.springframework.http.HttpStatus;
import jakarta.validation.Valid;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequestMapping("/users")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping("/me")
    public DataResponse<UserResponseData> getAuthenticatedUser(HttpServletRequest httpServletRequest) {
        return new DataResponse<>(userService.getAuthenticatedUser(
            AuthenticatedUserContext.requireUserId(httpServletRequest)
        ));
    }

    @GetMapping("/me/dashboard")
    public DataResponse<UserDashboardResponseData> getAuthenticatedUserDashboard(
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.getAuthenticatedUserDashboard(
            AuthenticatedUserContext.requireUserId(httpServletRequest)
        ));
    }

    @GetMapping("/suggestions")
    public PaginatedResponse<SuggestedUserResponseData> getSuggestedUsers(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        return userService.listSuggestedUsers(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            page,
            pageSize
        );
    }

    @GetMapping("/{userId}/public-profile")
    public DataResponse<PublicUserProfileResponseData> getPublicUserProfile(
        @PathVariable UUID userId,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.getPublicUserProfile(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            userId
        ));
    }

    @PostMapping("/me/blocks/{blockedUserId}")
    public DataResponse<UserBlockResponseData> blockUser(
        @PathVariable UUID blockedUserId,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.blockUser(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            blockedUserId
        ));
    }

    @DeleteMapping("/me/blocks/{blockedUserId}")
    public DataResponse<UserBlockResponseData> unblockUser(
        @PathVariable UUID blockedUserId,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.unblockUser(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            blockedUserId
        ));
    }

    @GetMapping("/me/blocks")
    public PaginatedResponse<UserBlockResponseData> getBlockedUsers(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        return userService.listBlockedUsers(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            page,
            pageSize
        );
    }

    @DeleteMapping("/me")
    public DataResponse<DeleteUserResponseData> deleteAuthenticatedUser(
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.withdrawAuthenticatedUser(
            AuthenticatedUserContext.requireUserId(httpServletRequest)
        ));
    }

    @PatchMapping("/me")
    public DataResponse<UserResponseData> updateAuthenticatedUser(
        @RequestBody UpdateUserProfileRequest request,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.updateAuthenticatedUser(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            request
        ));
    }

    @PostMapping(value = "/me/profile-image", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public DataResponse<UserResponseData> changeAuthenticatedUserProfileImage(
        @RequestParam("file") MultipartFile file,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.changeAuthenticatedUserProfileImage(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            file,
            resolveRequestPartNames(httpServletRequest)
        ));
    }

    @PostMapping("/me/payment-pin")
    public DataResponse<UserResponseData> setAuthenticatedUserPaymentPin(
        @Valid @RequestBody SetPaymentPinRequest request,
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.setAuthenticatedUserPaymentPin(
            AuthenticatedUserContext.requireUserId(httpServletRequest),
            request
        ));
    }

    @GetMapping("/me/payment-pin/status")
    public DataResponse<PaymentPinStatusResponseData> getAuthenticatedUserPaymentPinStatus(
        HttpServletRequest httpServletRequest
    ) {
        return new DataResponse<>(userService.getAuthenticatedUserPaymentPinStatus(
            AuthenticatedUserContext.requireUserId(httpServletRequest)
        ));
    }

    private Set<String> resolveRequestPartNames(HttpServletRequest request) {
        try {
            Collection<jakarta.servlet.http.Part> parts = request.getParts();
            return parts.stream()
                .map(jakarta.servlet.http.Part::getName)
                .collect(Collectors.toSet());
        } catch (Exception exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }
}
