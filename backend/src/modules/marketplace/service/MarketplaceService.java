package modules.marketplace.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import modules.closet.dto.ClothingItemResponseData;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.service.ClothingItemService;
import modules.marketplace.dto.CreateMarketplaceItemRequest;
import modules.marketplace.dto.DeleteMarketplaceItemResponse;
import modules.marketplace.dto.MarketplaceItemResponseData;
import modules.marketplace.dto.PaginatedResponse;
import modules.marketplace.dto.PaginationData;
import modules.marketplace.dto.UpdateMarketplaceItemRequest;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.marketplace.entity.MarketplaceStatus;
import modules.marketplace.mapper.MarketplaceItemMapper;
import modules.marketplace.repository.MarketplaceItemRepository;
import modules.marketplace.repository.MarketplaceItemSpecifications;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.service.ReferenceValidationService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MarketplaceService {

    private final MarketplaceItemRepository marketplaceItemRepository;
    private final MarketplaceItemMapper marketplaceItemMapper;
    private final ReferenceValidationService referenceValidationService;
    private final ClothingItemService clothingItemService;

    public MarketplaceService(
        MarketplaceItemRepository marketplaceItemRepository,
        MarketplaceItemMapper marketplaceItemMapper,
        ReferenceValidationService referenceValidationService,
        ClothingItemService clothingItemService
    ) {
        this.marketplaceItemRepository = marketplaceItemRepository;
        this.marketplaceItemMapper = marketplaceItemMapper;
        this.referenceValidationService = referenceValidationService;
        this.clothingItemService = clothingItemService;
    }

    public MarketplaceItemResponseData createMarketplaceItem(
        UUID authenticatedUserId,
        CreateMarketplaceItemRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        referenceValidationService.validateMarketplaceClothingItemOwnedByUser(
            authenticatedUserId,
            request.getClothingItemId()
        );

        MarketplaceItemEntity entity = marketplaceItemMapper.toNewEntity(authenticatedUserId, request, Instant.now());
        return toResponse(marketplaceItemRepository.save(entity));
    }

    @Transactional
    public MarketplaceItemResponseData createMarketplaceItemFromUpload(
        UUID authenticatedUserId,
        MultipartFile image,
        ClothingCategory requestedCategory,
        ClothingSeason requestedSeason,
        Set<String> closetUploadPartNames,
        CreateMarketplaceItemRequest listingRequest
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        validateListingRequest(listingRequest);

        ClothingItemResponseData clothingItem = clothingItemService.uploadClothingItem(
            authenticatedUserId,
            image,
            listingRequest.getTitle(),
            requestedCategory,
            requestedSeason,
            closetUploadPartNames
        );
        listingRequest.setClothingItemId(clothingItem.id());

        MarketplaceItemEntity entity = marketplaceItemMapper.toNewEntity(
            authenticatedUserId,
            listingRequest,
            Instant.now()
        );
        return marketplaceItemMapper.toResponse(
            marketplaceItemRepository.save(entity),
            clothingItem.category(),
            clothingItem.imageUrl()
        );
    }

    public PaginatedResponse<MarketplaceItemResponseData> listMarketplaceItems(
        UUID authenticatedUserId,
        int page,
        int pageSize,
        MarketplaceStatus status,
        UUID sellerUserId,
        MarketplaceCondition condition
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        referenceValidationService.validateUserReferenceExists(sellerUserId, "seller_user_id");

        Specification<MarketplaceItemEntity> specification = Specification
            .where(MarketplaceItemSpecifications.hasStatus(status))
            .and(MarketplaceItemSpecifications.hasSeller(sellerUserId))
            .and(MarketplaceItemSpecifications.hasCondition(condition));

        Page<MarketplaceItemEntity> resultPage = marketplaceItemRepository.findAll(
            specification,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        List<MarketplaceItemResponseData> items = resultPage.getContent()
            .stream()
            .map(this::toResponse)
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

    public MarketplaceItemResponseData getMarketplaceItem(UUID authenticatedUserId, UUID marketplaceItemId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        MarketplaceItemEntity entity = requireMarketplaceItem(marketplaceItemId);

        return toResponse(entity);
    }

    public MarketplaceItemResponseData updateMarketplaceItem(
        UUID authenticatedUserId,
        UUID marketplaceItemId,
        UpdateMarketplaceItemRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        MarketplaceItemEntity entity = requireOwnedMarketplaceItem(authenticatedUserId, marketplaceItemId);
        validateMutableFieldAccess(entity, request);
        validateStatusTransition(entity.getStatus(), request.getStatus());

        marketplaceItemMapper.applyUpdates(entity, request, Instant.now());
        return toResponse(marketplaceItemRepository.save(entity));
    }

    public DeleteMarketplaceItemResponse deleteMarketplaceItem(UUID authenticatedUserId, UUID marketplaceItemId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        MarketplaceItemEntity entity = requireOwnedMarketplaceItem(authenticatedUserId, marketplaceItemId);
        MarketplaceStatus currentStatus = entity.getStatus();
        if (currentStatus == MarketplaceStatus.SOLD) {
            throw invalidStatusTransition();
        }
        if (currentStatus == MarketplaceStatus.REMOVED) {
            return new DeleteMarketplaceItemResponse(true, entity.getId());
        }

        entity.setStatus(MarketplaceStatus.REMOVED);
        entity.setUpdatedAt(Instant.now());
        marketplaceItemRepository.save(entity);
        return new DeleteMarketplaceItemResponse(true, entity.getId());
    }

    public long countUserMarketplaceItems(UUID userId) {
        return marketplaceItemRepository.countBySellerUserId(userId);
    }

    public MarketplaceItemEntity requireMarketplaceItemForPayment(UUID marketplaceItemId) {
        return requireMarketplaceItem(marketplaceItemId);
    }

    public void markSoldAfterVerifiedPayment(UUID marketplaceItemId, Instant now) {
        MarketplaceItemEntity entity = requireMarketplaceItem(marketplaceItemId);
        if (entity.getStatus() != MarketplaceStatus.ACTIVE) {
            throw invalidStatusTransition();
        }

        entity.setStatus(MarketplaceStatus.SOLD);
        entity.setUpdatedAt(now);
        marketplaceItemRepository.save(entity);
    }

    private MarketplaceItemEntity requireOwnedMarketplaceItem(UUID authenticatedUserId, UUID marketplaceItemId) {
        MarketplaceItemEntity entity = requireMarketplaceItem(marketplaceItemId);
        if (!entity.getSellerUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "MARKETPLACE_ITEM_ACCESS_DENIED",
                "User does not own the listing.",
                HttpStatus.FORBIDDEN
            );
        }
        return entity;
    }

    private MarketplaceItemEntity requireMarketplaceItem(UUID marketplaceItemId) {
        return marketplaceItemRepository.findById(marketplaceItemId)
            .orElseThrow(() -> new ApiException(
                "MARKETPLACE_ITEM_NOT_FOUND",
                "Marketplace item does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }

    private MarketplaceItemResponseData toResponse(MarketplaceItemEntity entity) {
        ClothingItemReferenceEntity clothingItem = referenceValidationService.findClothingItemReference(
            entity.getClothingItemId()
        );

        return marketplaceItemMapper.toResponse(
            entity,
            clothingItem == null ? null : clothingItem.getCategory(),
            clothingItemService.resolveClientImageUrl(clothingItem == null ? null : clothingItem.getImageUrl())
        );
    }

    private void validateListingRequest(CreateMarketplaceItemRequest request) {
        if (request.getTitle() == null || request.getTitle().trim().isEmpty()
            || request.getPrice() == null
            || request.getPrice().signum() <= 0
            || request.getCurrency() == null
            || !request.getCurrency().matches("^[A-Z]{3}$")
            || request.getCondition() == null) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private void validateMutableFieldAccess(MarketplaceItemEntity entity, UpdateMarketplaceItemRequest request) {
        if ((entity.getStatus() == MarketplaceStatus.REMOVED || entity.getStatus() == MarketplaceStatus.SOLD)
            && (request.getTitle() != null
                || request.getDescription() != null
                || request.getPrice() != null
                || request.getCondition() != null)) {
            throw invalidStatusTransition();
        }
    }

    private void validateStatusTransition(MarketplaceStatus currentStatus, MarketplaceStatus requestedStatus) {
        if (requestedStatus == null) {
            return;
        }

        boolean allowed = switch (currentStatus) {
            case DRAFT -> requestedStatus == MarketplaceStatus.ACTIVE
                || requestedStatus == MarketplaceStatus.REMOVED;
            case ACTIVE -> requestedStatus == MarketplaceStatus.REMOVED;
            case RESERVED -> requestedStatus == MarketplaceStatus.REMOVED;
            case REMOVED -> requestedStatus == MarketplaceStatus.REMOVED;
            case SOLD -> requestedStatus == MarketplaceStatus.SOLD;
        };

        if (!allowed) {
            throw invalidStatusTransition();
        }
    }

    private ApiException invalidStatusTransition() {
        return new ApiException(
            "MARKETPLACE_INVALID_STATUS_TRANSITION",
            "Requested listing status transition is not allowed.",
            HttpStatus.CONFLICT
        );
    }
}
