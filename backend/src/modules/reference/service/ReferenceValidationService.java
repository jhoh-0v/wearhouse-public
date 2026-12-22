package modules.reference.service;

import com.wearhouse.backend.config.ApiException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceStatus;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.MarketplaceItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.reference.entity.PostReferenceEntity;
import modules.reference.repository.ClothingItemReferenceRepository;
import modules.reference.repository.MediaAssetReferenceRepository;
import modules.reference.repository.MarketplaceItemReferenceRepository;
import modules.reference.repository.OutfitReferenceRepository;
import modules.reference.repository.PostReferenceRepository;
import modules.reference.repository.RecommendationReferenceRepository;
import modules.reference.repository.UserReferenceRepository;
import modules.user.service.UserPrivacyService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ReferenceValidationService {

    private final UserReferenceRepository userReferenceRepository;
    private final OutfitReferenceRepository outfitReferenceRepository;
    private final ClothingItemReferenceRepository clothingItemReferenceRepository;
    private final MediaAssetReferenceRepository mediaAssetReferenceRepository;
    private final MarketplaceItemReferenceRepository marketplaceItemReferenceRepository;
    private final PostReferenceRepository postReferenceRepository;
    private final RecommendationReferenceRepository recommendationReferenceRepository;
    private final UserPrivacyService userPrivacyService;

    public ReferenceValidationService(
        UserReferenceRepository userReferenceRepository,
        OutfitReferenceRepository outfitReferenceRepository,
        ClothingItemReferenceRepository clothingItemReferenceRepository,
        MediaAssetReferenceRepository mediaAssetReferenceRepository,
        MarketplaceItemReferenceRepository marketplaceItemReferenceRepository,
        PostReferenceRepository postReferenceRepository,
        RecommendationReferenceRepository recommendationReferenceRepository,
        UserPrivacyService userPrivacyService
    ) {
        this.userReferenceRepository = userReferenceRepository;
        this.outfitReferenceRepository = outfitReferenceRepository;
        this.clothingItemReferenceRepository = clothingItemReferenceRepository;
        this.mediaAssetReferenceRepository = mediaAssetReferenceRepository;
        this.marketplaceItemReferenceRepository = marketplaceItemReferenceRepository;
        this.postReferenceRepository = postReferenceRepository;
        this.recommendationReferenceRepository = recommendationReferenceRepository;
        this.userPrivacyService = userPrivacyService;
    }

    public void validateAuthenticatedUserExists(UUID authenticatedUserId) {
        if (!userReferenceRepository.existsById(authenticatedUserId)) {
            throw new ApiException(
                "AUTH_UNAUTHORIZED",
                "Authentication required for this endpoint.",
                HttpStatus.UNAUTHORIZED
            );
        }
    }

    public void validateOptionalReferences(
        UUID outfitId,
        List<UUID> clothingItemIds,
        List<UUID> mediaAssetIds
    ) {
        if (outfitId != null && !outfitReferenceRepository.existsById(outfitId)) {
            throw invalidRequest("outfit_id must reference an existing Outfit.");
        }

        if (clothingItemIds != null) {
            for (UUID clothingItemId : clothingItemIds) {
                if (!clothingItemReferenceRepository.existsById(clothingItemId)) {
                    throw invalidRequest("clothing_item_ids must reference existing ClothingItem entities only.");
                }
            }
        }

        if (mediaAssetIds != null) {
            for (UUID mediaAssetId : mediaAssetIds) {
                if (!mediaAssetReferenceRepository.existsById(mediaAssetId)) {
                    throw invalidRequest("media_asset_ids must reference existing MediaAsset entities only.");
                }
            }
        }
    }

    public void validatePostAuthorReferences(
        UUID authenticatedUserId,
        UUID outfitId,
        List<UUID> clothingItemIds,
        List<UUID> mediaAssetIds
    ) {
        if (outfitId != null) {
            requireOwnedOutfit(authenticatedUserId, outfitId);
        }

        if (clothingItemIds != null) {
            requireOwnedClothingItems(
                authenticatedUserId,
                clothingItemIds,
                "CLOTHING_ITEM_NOT_FOUND",
                "CLOTHING_ITEM_ACCESS_DENIED",
                "Clothing item does not exist.",
                "User does not own the clothing item."
            );
        }

        validateOptionalReferences(null, null, mediaAssetIds);
    }

    public void validateClothingItemsOwnedByUser(UUID authenticatedUserId, List<UUID> clothingItemIds) {
        if (clothingItemIds == null) {
            throw invalidRequest("clothing_item_ids is required.");
        }

        for (UUID clothingItemId : clothingItemIds) {
            if (!clothingItemReferenceRepository.existsById(clothingItemId)) {
                throw new ApiException(
                    "OUTFIT_INVALID_ITEM_REFERENCE",
                    "Outfit references invalid clothing items.",
                    HttpStatus.BAD_REQUEST
                );
            }

            if (!clothingItemReferenceRepository.existsByIdAndUserId(clothingItemId, authenticatedUserId)) {
                throw new ApiException(
                    "OUTFIT_ACCESS_DENIED",
                    "User does not own the outfit.",
                    HttpStatus.FORBIDDEN
                );
            }
        }
    }

    public void validateMarketplaceClothingItemOwnedByUser(UUID authenticatedUserId, UUID clothingItemId) {
        if (clothingItemId == null || !clothingItemReferenceRepository.existsByIdAndUserId(clothingItemId, authenticatedUserId)) {
            throw new ApiException(
                "MARKETPLACE_INVALID_CLOTHING_ITEM",
                "Referenced clothing item is invalid.",
                HttpStatus.BAD_REQUEST
            );
        }
    }

    public OutfitReferenceEntity requireOwnedOutfit(UUID authenticatedUserId, UUID outfitId) {
        OutfitReferenceEntity outfit = outfitReferenceRepository.findById(outfitId)
            .orElseThrow(() -> new ApiException(
                "OUTFIT_NOT_FOUND",
                "Outfit does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!outfit.getUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "OUTFIT_ACCESS_DENIED",
                "User does not own the outfit.",
                HttpStatus.FORBIDDEN
            );
        }

        return outfit;
    }

    public void validateRecommendationExcludedItemsOwnedByUser(UUID authenticatedUserId, List<UUID> clothingItemIds) {
        if (clothingItemIds == null) {
            return;
        }

        for (UUID clothingItemId : clothingItemIds) {
            if (!clothingItemReferenceRepository.existsByIdAndUserId(clothingItemId, authenticatedUserId)) {
                throw new ApiException(
                    "RECOMMENDATION_ITEM_REFERENCE_INVALID",
                    "Recommendation references invalid clothing items.",
                    HttpStatus.BAD_REQUEST
                );
            }
        }
    }

    public List<UUID> findOwnedClothingItemIds(UUID authenticatedUserId) {
        return clothingItemReferenceRepository.findAllByUserId(authenticatedUserId)
            .stream()
            .map(ClothingItemReferenceEntity::getId)
            .toList();
    }

    public List<ClothingItemReferenceEntity> findOwnedClothingItems(UUID authenticatedUserId) {
        return clothingItemReferenceRepository.findAllByUserId(authenticatedUserId);
    }

    public List<ClothingItemReferenceEntity> findClothingItemsByIds(List<UUID> clothingItemIds) {
        if (clothingItemIds == null || clothingItemIds.isEmpty()) {
            return List.of();
        }
        return clothingItemReferenceRepository.findAllByIdIn(clothingItemIds);
    }

    public List<ClothingItemReferenceEntity> findRecommendationAvailableOwnedClothingItems(UUID authenticatedUserId) {
        Set<UUID> unavailableClothingItemIds = marketplaceItemReferenceRepository
            .findAllBySellerUserIdAndStatusNot(authenticatedUserId, MarketplaceStatus.REMOVED)
            .stream()
            .map(MarketplaceItemReferenceEntity::getClothingItemId)
            .collect(java.util.stream.Collectors.toSet());

        return clothingItemReferenceRepository.findAllByUserId(authenticatedUserId)
            .stream()
            .filter(item -> !unavailableClothingItemIds.contains(item.getId()))
            .toList();
    }

    public String findClothingItemImageUrl(UUID clothingItemId) {
        if (clothingItemId == null) {
            return null;
        }
        return clothingItemReferenceRepository.findById(clothingItemId)
            .map(ClothingItemReferenceEntity::getImageUrl)
            .orElse(null);
    }

    public ClothingItemReferenceEntity findClothingItemReference(UUID clothingItemId) {
        if (clothingItemId == null) {
            return null;
        }
        return clothingItemReferenceRepository.findById(clothingItemId).orElse(null);
    }

    public List<ClothingItemReferenceEntity> requireOwnedClothingItems(
        UUID authenticatedUserId,
        List<UUID> clothingItemIds,
        String notFoundCode,
        String accessDeniedCode,
        String notFoundMessage,
        String accessDeniedMessage
    ) {
        if (clothingItemIds == null) {
            throw invalidRequest("clothing_item_ids is required.");
        }

        return clothingItemIds.stream()
            .map(clothingItemId -> requireOwnedClothingItem(
                authenticatedUserId,
                clothingItemId,
                notFoundCode,
                accessDeniedCode,
                notFoundMessage,
                accessDeniedMessage
            ))
            .toList();
    }

    private ClothingItemReferenceEntity requireOwnedClothingItem(
        UUID authenticatedUserId,
        UUID clothingItemId,
        String notFoundCode,
        String accessDeniedCode,
        String notFoundMessage,
        String accessDeniedMessage
    ) {
        ClothingItemReferenceEntity clothingItem = clothingItemReferenceRepository.findById(clothingItemId)
            .orElseThrow(() -> new ApiException(
                notFoundCode,
                notFoundMessage,
                HttpStatus.NOT_FOUND
            ));

        if (!clothingItem.getUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                accessDeniedCode,
                accessDeniedMessage,
                HttpStatus.FORBIDDEN
            );
        }

        return clothingItem;
    }

    public void validateUserReferenceExists(UUID userId, String fieldName) {
        if (userId != null && !userReferenceRepository.existsById(userId)) {
            throw invalidRequest(fieldName + " must reference a valid User.");
        }
    }

    public MarketplaceItemReferenceEntity requireMarketplaceItem(UUID marketplaceItemId) {
        return marketplaceItemReferenceRepository.findById(marketplaceItemId)
            .orElseThrow(() -> new ApiException(
                "MARKETPLACE_ITEM_NOT_FOUND",
                "Marketplace item does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }

    public ClothingItemReferenceEntity requireActiveMarketplaceTryOnClothingItem(UUID marketplaceItemId) {
        MarketplaceItemReferenceEntity marketplaceItem = requireMarketplaceItem(marketplaceItemId);
        if (marketplaceItem.getStatus() != MarketplaceStatus.ACTIVE) {
            throw new ApiException(
                "MARKETPLACE_ITEM_NOT_ACTIVE",
                "Listing is not active.",
                HttpStatus.CONFLICT
            );
        }

        return clothingItemReferenceRepository.findById(marketplaceItem.getClothingItemId())
            .orElseThrow(() -> new ApiException(
                "MARKETPLACE_INVALID_CLOTHING_ITEM",
                "Referenced clothing item is invalid.",
                HttpStatus.BAD_REQUEST
            ));
    }

    public boolean hasBlockingClothingItemReferences(UUID clothingItemId) {
        return findBlockingClothingItemReferences(clothingItemId).hasAny();
    }

    public ClothingItemReferenceBlockers findBlockingClothingItemReferences(UUID clothingItemId) {
        boolean outfit = outfitReferenceRepository.existsReferencingClothingItemId(clothingItemId);
        boolean post = postReferenceRepository.existsReferencingClothingItemId(clothingItemId);
        boolean marketplace = marketplaceItemReferenceRepository.existsByClothingItemIdAndStatusNot(
                clothingItemId,
                MarketplaceStatus.REMOVED
            );
        boolean recommendation = recommendationReferenceRepository.existsReferencingClothingItemId(clothingItemId);

        return new ClothingItemReferenceBlockers(outfit, post, marketplace, recommendation);
    }

    public record ClothingItemReferenceBlockers(
        boolean outfit,
        boolean post,
        boolean marketplace,
        boolean recommendation
    ) {
        public boolean hasAny() {
            return outfit || post || marketplace;
        }
    }

    public boolean hasBlockingOutfitReferences(UUID outfitId) {
        return findBlockingOutfitReferences(outfitId).hasAny();
    }

    public OutfitReferenceBlockers findBlockingOutfitReferences(UUID outfitId) {
        boolean post = postReferenceRepository.existsReferencingOutfitId(outfitId);
        boolean recommendation = recommendationReferenceRepository.existsReferencingOutfitId(outfitId);

        return new OutfitReferenceBlockers(post, recommendation);
    }

    public record OutfitReferenceBlockers(
        boolean post,
        boolean recommendation
    ) {
        public boolean hasAny() {
            return post || recommendation;
        }
    }

    public PostReferenceEntity requireVisiblePostStyleContext(UUID authenticatedUserId, UUID postId) {
        PostReferenceEntity post = postReferenceRepository.findById(postId)
            .orElseThrow(() -> new ApiException(
                "POST_NOT_FOUND",
                "Post does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if ("deleted".equals(post.getStatus())) {
            throw new ApiException(
                "POST_ACCESS_DENIED",
                "User cannot access this post.",
                HttpStatus.FORBIDDEN
            );
        }

        if (!post.getAuthorUserId().equals(authenticatedUserId)
            && (!"public".equals(post.getVisibility())
            || !userPrivacyService.canViewPublicContent(authenticatedUserId, post.getAuthorUserId()))) {
            throw new ApiException(
                "POST_ACCESS_DENIED",
                "User cannot access this post.",
                HttpStatus.FORBIDDEN
            );
        }

        return post;
    }

    private ApiException invalidRequest(String message) {
        return new ApiException("INVALID_REQUEST", message, HttpStatus.BAD_REQUEST);
    }
}
