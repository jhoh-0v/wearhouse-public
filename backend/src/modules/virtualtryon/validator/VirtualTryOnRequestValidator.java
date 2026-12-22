package modules.virtualtryon.validator;

import com.wearhouse.backend.config.ApiException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.virtualtryon.dto.CreatePreviewRequest;
import modules.virtualtryon.service.GeneratedPreviewResult;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class VirtualTryOnRequestValidator {

    public void validatePreviewRequest(CreatePreviewRequest request) {
        if (request == null) {
            throw invalidRequest();
        }

        List<UUID> clothingItemIds = request.getClothingItemIds();
        if ((clothingItemIds == null || clothingItemIds.isEmpty()) && request.getMarketplaceItemId() == null) {
            throw invalidRequest();
        }

        if (clothingItemIds != null) {
            if (clothingItemIds.isEmpty()) {
                throw invalidRequest();
            }

            Set<UUID> uniqueIds = new LinkedHashSet<>(clothingItemIds);
            if (uniqueIds.size() != clothingItemIds.size()) {
                throw invalidRequest();
            }
        }
    }

    public void validateResolvedClothingItemIds(List<UUID> clothingItemIds) {
        if (clothingItemIds == null || clothingItemIds.isEmpty()) {
            throw invalidRequest();
        }

        Set<UUID> uniqueIds = new LinkedHashSet<>(clothingItemIds);
        if (uniqueIds.size() != clothingItemIds.size()) {
            throw invalidRequest();
        }
    }

    public void validateResolvedTryOnSlots(List<ClothingItemReferenceEntity> clothingItems) {
        if (clothingItems == null || clothingItems.isEmpty()) {
            throw invalidRequest();
        }

        Set<ClothingCategory> occupiedSlots = new LinkedHashSet<>();
        for (ClothingItemReferenceEntity clothingItem : clothingItems) {
            if (clothingItem == null || clothingItem.getCategory() == null) {
                throw invalidRequest();
            }

            ClothingCategory slot = normalizeTryOnSlot(clothingItem.getCategory());
            if (!occupiedSlots.add(slot)) {
                throw invalidRequest();
            }
        }
    }

    public void validateGeneratedPreview(GeneratedPreviewResult generatedPreview, List<UUID> requestedClothingItemIds) {
        if (generatedPreview == null
            || generatedPreview.content() == null
            || generatedPreview.content().length == 0
            || generatedPreview.mimeType() == null
            || generatedPreview.mimeType().isBlank()
            || generatedPreview.renderedClothingItemIds() == null) {
            throw processingFailed();
        }

        Set<UUID> requestedIds = new LinkedHashSet<>(requestedClothingItemIds);
        Set<UUID> renderedIds = new LinkedHashSet<>(generatedPreview.renderedClothingItemIds());
        if (renderedIds.size() != generatedPreview.renderedClothingItemIds().size()) {
            throw processingFailed();
        }
        if (!requestedIds.equals(renderedIds)) {
            throw processingFailed();
        }
    }

    private ApiException invalidRequest() {
        return new ApiException(
            "INVALID_REQUEST",
            "Request payload is invalid.",
            HttpStatus.BAD_REQUEST
        );
    }

    private ApiException processingFailed() {
        return new ApiException(
            "MEDIA_PROCESSING_FAILED",
            "Media processing failed.",
            HttpStatus.INTERNAL_SERVER_ERROR
        );
    }

    private ClothingCategory normalizeTryOnSlot(ClothingCategory category) {
        return category == ClothingCategory.BOOTS ? ClothingCategory.SHOES : category;
    }
}
