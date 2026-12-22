package modules.virtualtryon.service;

import com.wearhouse.backend.config.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import modules.media.dto.MediaAssetResponseData;
import modules.media.service.MediaService;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.reference.service.ReferenceValidationService;
import modules.user.dto.UserResponseData;
import modules.user.service.UserService;
import modules.virtualtryon.dto.CreatePreviewRequest;
import modules.virtualtryon.validator.VirtualTryOnRequestValidator;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class VirtualTryOnService {

    private final ReferenceValidationService referenceValidationService;
    private final VirtualTryOnRequestValidator virtualTryOnRequestValidator;
    private final VirtualTryOnGenerationPipeline virtualTryOnGenerationPipeline;
    private final MediaService mediaService;
    private final UserService userService;
    private final MannequinPresetSelector mannequinPresetSelector;

    public VirtualTryOnService(
        ReferenceValidationService referenceValidationService,
        VirtualTryOnRequestValidator virtualTryOnRequestValidator,
        VirtualTryOnGenerationPipeline virtualTryOnGenerationPipeline,
        MediaService mediaService,
        UserService userService,
        MannequinPresetSelector mannequinPresetSelector
    ) {
        this.referenceValidationService = referenceValidationService;
        this.virtualTryOnRequestValidator = virtualTryOnRequestValidator;
        this.virtualTryOnGenerationPipeline = virtualTryOnGenerationPipeline;
        this.mediaService = mediaService;
        this.userService = userService;
        this.mannequinPresetSelector = mannequinPresetSelector;
    }

    public MediaAssetResponseData createPreview(UUID authenticatedUserId, CreatePreviewRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        virtualTryOnRequestValidator.validatePreviewRequest(request);

        List<ClothingItemReferenceEntity> clothingItems = resolveClothingItems(authenticatedUserId, request);
        List<UUID> requestedClothingItemIds = clothingItems.stream()
            .map(ClothingItemReferenceEntity::getId)
            .toList();
        virtualTryOnRequestValidator.validateResolvedClothingItemIds(requestedClothingItemIds);
        virtualTryOnRequestValidator.validateResolvedTryOnSlots(clothingItems);

        OutfitReferenceEntity sourceOutfit = request.getSourceOutfitId() == null
            ? null
            : referenceValidationService.requireOwnedOutfit(authenticatedUserId, request.getSourceOutfitId());
        UserResponseData authenticatedUser = userService.getAuthenticatedUser(authenticatedUserId);

        GeneratedPreviewResult generatedPreview;
        try {
            generatedPreview = virtualTryOnGenerationPipeline.generate(
                clothingItems,
                sourceOutfit,
                mannequinPresetSelector.select(authenticatedUser)
            );
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_PROCESSING_FAILED",
                "Media processing failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }

        virtualTryOnRequestValidator.validateGeneratedPreview(generatedPreview, requestedClothingItemIds);
        try {
            return mediaService.createGeneratedPreview(
                authenticatedUserId,
                generatedPreview.mimeType(),
                generatedPreview.content()
            );
        } catch (ApiException exception) {
            if ("MEDIA_UPLOAD_FAILED".equals(exception.getErrorCode())) {
                throw new ApiException(
                    "MEDIA_PROCESSING_FAILED",
                    "Media processing failed.",
                    HttpStatus.INTERNAL_SERVER_ERROR
                );
            }
            throw exception;
        }
    }

    private List<ClothingItemReferenceEntity> resolveClothingItems(
        UUID authenticatedUserId,
        CreatePreviewRequest request
    ) {
        List<ClothingItemReferenceEntity> resolvedItems = new ArrayList<>();
        if (request.getClothingItemIds() != null) {
            resolvedItems.addAll(referenceValidationService.requireOwnedClothingItems(
                authenticatedUserId,
                request.getClothingItemIds(),
                "CLOTHING_ITEM_NOT_FOUND",
                "CLOTHING_ITEM_ACCESS_DENIED",
                "Clothing item does not exist.",
                "User does not own the clothing item."
            ));
        }

        if (request.getMarketplaceItemId() != null) {
            resolvedItems.add(referenceValidationService.requireActiveMarketplaceTryOnClothingItem(
                request.getMarketplaceItemId()
            ));
        }

        return resolvedItems;
    }
}
