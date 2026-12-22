package modules.user.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import modules.closet.service.ClothingItemService;
import modules.community.service.PostService;
import modules.marketplace.service.MarketplaceService;
import modules.media.service.MediaService;
import modules.outfit.service.OutfitService;
import modules.user.dto.PaginatedResponse;
import modules.user.dto.PaginationData;
import modules.user.dto.PaymentPinStatusResponseData;
import modules.user.dto.PublicUserProfileResponseData;
import modules.user.dto.SuggestedUserResponseData;
import modules.user.dto.UpdateUserProfileRequest;
import modules.user.dto.DeleteUserResponseData;
import modules.user.dto.UserBlockResponseData;
import modules.user.dto.UserDashboardResponseData;
import modules.user.dto.UserResponseData;
import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserEntity;
import modules.user.mapper.UserMapper;
import modules.user.repository.SuggestedUserProjection;
import modules.user.repository.UserRepository;
import modules.user.validator.UserProfileValidator;
import modules.user.dto.SetPaymentPinRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final UserProfileValidator userProfileValidator;
    private final MediaService mediaService;
    private final ClothingItemService clothingItemService;
    private final OutfitService outfitService;
    private final PostService postService;
    private final MarketplaceService marketplaceService;
    private final UserPrivacyService userPrivacyService;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    public UserService(
        UserRepository userRepository,
        UserMapper userMapper,
        UserProfileValidator userProfileValidator,
        MediaService mediaService,
        ClothingItemService clothingItemService,
        OutfitService outfitService,
        PostService postService,
        MarketplaceService marketplaceService,
        UserPrivacyService userPrivacyService
    ) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.userProfileValidator = userProfileValidator;
        this.mediaService = mediaService;
        this.clothingItemService = clothingItemService;
        this.outfitService = outfitService;
        this.postService = postService;
        this.marketplaceService = marketplaceService;
        this.userPrivacyService = userPrivacyService;
    }

    @Transactional
    public UserResponseData setAuthenticatedUserPaymentPin(UUID authenticatedUserId, SetPaymentPinRequest request) {
        UserEntity user = requireUser(authenticatedUserId);

        String pin = request.getPaymentPin();
        if (pin == null || !pin.matches("^\\d{6}$")) {
            throw new ApiException("INVALID_REQUEST", "Payment PIN must be a 6-digit string.", HttpStatus.BAD_REQUEST);
        }

        if (user.getPaymentPin() != null) {
            String currentPin = request.getCurrentPaymentPin();
            if (currentPin == null || !passwordEncoder.matches(currentPin, user.getPaymentPin())) {
                throw new ApiException("PAYMENT_PIN_INVALID", "Current payment PIN is invalid.", HttpStatus.BAD_REQUEST);
            }
        }

        user.setPaymentPin(passwordEncoder.encode(pin));
        user.setPinFailCount(0);
        user.setLockedUntil(null);
        user.setUpdatedAt(Instant.now());
        return toResponse(userRepository.save(user));
    }

    public UserResponseData getAuthenticatedUser(UUID authenticatedUserId) {
        return toResponse(requireUser(authenticatedUserId));
    }

    public PaymentPinStatusResponseData getAuthenticatedUserPaymentPinStatus(UUID authenticatedUserId) {
        UserEntity user = requireUser(authenticatedUserId);
        return new PaymentPinStatusResponseData(user.getPaymentPin() != null);
    }

    public PublicUserProfileResponseData getPublicUserProfile(UUID authenticatedUserId, UUID userId) {
        requireUser(authenticatedUserId);
        UserEntity user = requireUser(userId);
        if (!userPrivacyService.canViewPublicProfile(authenticatedUserId, user)) {
            throw new ApiException(
                "USER_PROFILE_PRIVATE",
                "User profile is private.",
                HttpStatus.FORBIDDEN
            );
        }

        return userMapper.toPublicProfileResponse(user, mediaService.resolveClientMediaUrl(user.getProfileImageUrl()));
    }

    public PaginatedResponse<SuggestedUserResponseData> listSuggestedUsers(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        requireUser(authenticatedUserId);

        Page<SuggestedUserProjection> resultPage = userRepository.findSuggestedUsers(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize)
        );

        return new PaginatedResponse<>(
            resultPage.getContent()
                .stream()
                .map(projection -> new SuggestedUserResponseData(
                    projection.getId(),
                    projection.getDisplayName(),
                    mediaService.resolveClientMediaUrl(projection.getProfileImageUrl()),
                    projection.getPublicPostCount(),
                    projection.getReceivedLikeCount()
                ))
                .toList(),
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    public UserBlockResponseData blockUser(UUID authenticatedUserId, UUID blockedUserId) {
        return userPrivacyService.blockUser(authenticatedUserId, blockedUserId);
    }

    public UserBlockResponseData unblockUser(UUID authenticatedUserId, UUID blockedUserId) {
        return userPrivacyService.unblockUser(authenticatedUserId, blockedUserId);
    }

    public PaginatedResponse<UserBlockResponseData> listBlockedUsers(UUID authenticatedUserId, int page, int pageSize) {
        return userPrivacyService.listBlockedUsers(authenticatedUserId, page, pageSize);
    }

    @Transactional
    public DeleteUserResponseData withdrawAuthenticatedUser(UUID authenticatedUserId) {
        UserEntity user = requireUser(authenticatedUserId);
        String compactId = authenticatedUserId.toString().replace("-", "");

        user.setEmail("withdrawn-" + compactId + "@withdrawn.local");
        user.setUsername("withdrawn_" + compactId);
        user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
        user.setDisplayName("탈퇴한 사용자");
        user.setProfileImageUrl(null);
        user.setAccountVisibility(UserAccountVisibility.PRIVATE);
        user.setHeightCm(null);
        user.setWeightKg(null);
        user.setPaymentPin(null);
        user.setPinFailCount(0);
        user.setLockedUntil(null);
        user.setUpdatedAt(Instant.now());
        userRepository.save(user);

        return new DeleteUserResponseData(authenticatedUserId, true);
    }

    public UserDashboardResponseData getAuthenticatedUserDashboard(UUID authenticatedUserId) {
        requireUser(authenticatedUserId);

        return new UserDashboardResponseData(
            clothingItemService.countUserClothingItems(authenticatedUserId),
            outfitService.countUserOutfits(authenticatedUserId),
            postService.countUserActivePosts(authenticatedUserId),
            marketplaceService.countUserMarketplaceItems(authenticatedUserId),
            postService.countUserReceivedLikes(authenticatedUserId),
            clothingItemService.findUserPreferredBrand(authenticatedUserId),
            clothingItemService.findUserPreferredColor(authenticatedUserId),
            outfitService.findLatestUserOutfitName(authenticatedUserId)
        );
    }

    @Transactional
    public UserResponseData updateAuthenticatedUser(UUID authenticatedUserId, UpdateUserProfileRequest request) {
        UserEntity user = requireUser(authenticatedUserId);
        userProfileValidator.validate(request);

        boolean changed = applyUpdates(user, request);
        if (changed) {
            user.setUpdatedAt(Instant.now());
            user = userRepository.save(user);
        }

        return toResponse(user);
    }

    @Transactional
    public UserResponseData changeAuthenticatedUserProfileImage(
        UUID authenticatedUserId,
        org.springframework.web.multipart.MultipartFile file,
        Set<String> requestPartNames
    ) {
        UserEntity user = requireUser(authenticatedUserId);

        MediaService.ProfileImageUploadResult uploadedImage = mediaService.uploadProfileImage(
            authenticatedUserId,
            file,
            requestPartNames
        );

        user.setProfileImageUrl(uploadedImage.stableStorageUrl());
        user.setUpdatedAt(Instant.now());
        return toResponse(userRepository.save(user));
    }

    private boolean applyUpdates(UserEntity user, UpdateUserProfileRequest request) {
        boolean changed = false;

        if (request.isDisplayNameSet()) {
            user.setDisplayName(request.getDisplayName());
            changed = true;
        }

        if (request.isProfileImageUrlSet()) {
            user.setProfileImageUrl(request.getProfileImageUrl());
            changed = true;
        }

        if (request.isAccountVisibilitySet()) {
            user.setAccountVisibility(request.getAccountVisibility());
            changed = true;
        }

        if (request.isGenderSet()) {
            user.setGender(request.getGender());
            changed = true;
        }

        if (request.isAgeGroupSet()) {
            user.setAgeGroup(request.getAgeGroup());
            changed = true;
        }

        if (request.isHeightCmSet()) {
            user.setHeightCm(request.getHeightCm());
            changed = true;
        }

        if (request.isWeightKgSet()) {
            user.setWeightKg(request.getWeightKg());
            changed = true;
        }

        return changed;
    }

    private UserResponseData toResponse(UserEntity user) {
        return userMapper.toResponse(user, mediaService.resolveClientMediaUrl(user.getProfileImageUrl()));
    }

    private UserEntity requireUser(UUID authenticatedUserId) {
        return userRepository.findById(authenticatedUserId)
            .orElseThrow(() -> new ApiException(
                "USER_NOT_FOUND",
                "The requested user does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }
}
