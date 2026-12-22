package modules.virtualtryon.validator;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.wearhouse.backend.config.ApiException;
import java.util.List;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.virtualtryon.dto.CreatePreviewRequest;
import org.junit.jupiter.api.Test;

class VirtualTryOnRequestValidatorTest {

    private final VirtualTryOnRequestValidator validator = new VirtualTryOnRequestValidator();

    @Test
    void validatePreviewRequestAllowsMarketplaceOnlyRequest() {
        CreatePreviewRequest request = new CreatePreviewRequest();
        request.setMarketplaceItemId(UUID.randomUUID());

        assertThatCode(() -> validator.validatePreviewRequest(request)).doesNotThrowAnyException();
    }

    @Test
    void validatePreviewRequestRejectsMissingClothingAndMarketplaceIds() {
        CreatePreviewRequest request = new CreatePreviewRequest();

        assertThatThrownBy(() -> validator.validatePreviewRequest(request))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                org.assertj.core.api.Assertions.assertThat(apiException.getErrorCode()).isEqualTo("INVALID_REQUEST");
            });
    }

    @Test
    void validateResolvedClothingItemIdsRejectsDuplicateDirectAndMarketplaceDerivedIds() {
        UUID clothingItemId = UUID.randomUUID();

        assertThatThrownBy(() -> validator.validateResolvedClothingItemIds(List.of(clothingItemId, clothingItemId)))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                org.assertj.core.api.Assertions.assertThat(apiException.getErrorCode()).isEqualTo("INVALID_REQUEST");
            });
    }

    @Test
    void validateResolvedTryOnSlotsRejectsDuplicateCoreSlots() {
        assertThatThrownBy(() -> validator.validateResolvedTryOnSlots(List.of(
                clothingItem(ClothingCategory.TOP),
                clothingItem(ClothingCategory.TOP)
            )))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                org.assertj.core.api.Assertions.assertThat(apiException.getErrorCode()).isEqualTo("INVALID_REQUEST");
            });
    }

    @Test
    void validateResolvedTryOnSlotsTreatsBootsAsShoesSlot() {
        assertThatThrownBy(() -> validator.validateResolvedTryOnSlots(List.of(
                clothingItem(ClothingCategory.SHOES),
                clothingItem(ClothingCategory.BOOTS)
            )))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                org.assertj.core.api.Assertions.assertThat(apiException.getErrorCode()).isEqualTo("INVALID_REQUEST");
            });
    }

    private ClothingItemReferenceEntity clothingItem(ClothingCategory category) {
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setId(UUID.randomUUID());
        item.setCategory(category);
        return item;
    }
}
