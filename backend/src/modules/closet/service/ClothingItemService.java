package modules.closet.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import modules.closet.dto.ClothingItemResponseData;
import modules.closet.dto.CreateClothingItemRequest;
import modules.closet.dto.DeleteClothingItemResponse;
import modules.closet.dto.PaginatedResponse;
import modules.closet.dto.PaginationData;
import modules.closet.dto.UpdateClothingItemRequest;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingItemEntity;
import modules.closet.entity.ClothingSeason;
import modules.closet.mapper.ClothingItemMapper;
import modules.closet.repository.ClothingItemRepository;
import modules.closet.repository.ClothingItemSpecifications;
import modules.closet.validator.ClothingUploadValidator;
import modules.media.service.MediaService;
import modules.reference.service.ReferenceValidationService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ClothingItemService {

    private static final Logger LOGGER = LoggerFactory.getLogger(ClothingItemService.class);

    private final ClothingItemRepository clothingItemRepository;
    private final ClothingItemMapper clothingItemMapper;
    private final ReferenceValidationService referenceValidationService;
    private final MediaService mediaService;
    private final ClothingAnalysisPipeline clothingAnalysisPipeline;
    private final ClothingUploadValidator clothingUploadValidator;
    private final ClothingImagePreprocessor clothingImagePreprocessor;

    public ClothingItemService(
        ClothingItemRepository clothingItemRepository,
        ClothingItemMapper clothingItemMapper,
        ReferenceValidationService referenceValidationService,
        MediaService mediaService,
        ClothingAnalysisPipeline clothingAnalysisPipeline,
        ClothingUploadValidator clothingUploadValidator,
        ClothingImagePreprocessor clothingImagePreprocessor
    ) {
        this.clothingItemRepository = clothingItemRepository;
        this.clothingItemMapper = clothingItemMapper;
        this.referenceValidationService = referenceValidationService;
        this.mediaService = mediaService;
        this.clothingAnalysisPipeline = clothingAnalysisPipeline;
        this.clothingUploadValidator = clothingUploadValidator;
        this.clothingImagePreprocessor = clothingImagePreprocessor;
    }

    public ClothingItemResponseData createClothingItem(UUID authenticatedUserId, CreateClothingItemRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        ClothingItemEntity entity = clothingItemMapper.toNewEntity(authenticatedUserId, request, Instant.now());
        return toResponse(clothingItemRepository.save(entity));
    }

    public ClothingItemResponseData uploadClothingItem(
        UUID authenticatedUserId,
        MultipartFile image,
        String title,
        ClothingCategory requestedCategory,
        ClothingSeason requestedSeason,
        Set<String> requestPartNames
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        mediaService.validateClothingImageUpload(image, requestPartNames);
        MultipartFile normalizedImage = clothingImagePreprocessor.preprocess(image);

        MediaService.ClosetMediaUploadResult uploadedImage = mediaService.uploadClothingImage(
            authenticatedUserId,
            normalizedImage,
            requestPartNames
        );
        ClothingAnalysisResult analysisResult = clothingAnalysisPipeline.analyze(
            uploadedImage.stableStorageUrl(),
            normalizedImage,
            requestedCategory,
            requestedSeason
        );
        CreateClothingItemRequest createRequest = clothingUploadValidator.toCreateRequest(
            uploadedImage.stableStorageUrl(),
            analysisResult
        );
        createRequest.setTitle(title);

        ClothingItemEntity entity = clothingItemMapper.toNewEntity(authenticatedUserId, createRequest, Instant.now());
        return toResponse(clothingItemRepository.save(entity));
    }

    public PaginatedResponse<ClothingItemResponseData> listClothingItems(
        UUID authenticatedUserId,
        int page,
        int pageSize,
        ClothingCategory category,
        ClothingSeason season
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Specification<ClothingItemEntity> specification = Specification
            .where(ClothingItemSpecifications.ownedBy(authenticatedUserId))
            .and(ClothingItemSpecifications.hasCategory(category))
            .and(ClothingItemSpecifications.hasSeason(season));

        Page<ClothingItemEntity> resultPage = clothingItemRepository.findAll(
            specification,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        List<ClothingItemResponseData> items = resultPage.getContent()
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

    public ClothingItemResponseData getClothingItem(UUID authenticatedUserId, UUID clothingItemId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        return toResponse(requireOwnedClothingItem(authenticatedUserId, clothingItemId));
    }

    public ClothingItemResponseData updateClothingItem(
        UUID authenticatedUserId,
        UUID clothingItemId,
        UpdateClothingItemRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        ClothingItemEntity entity = requireOwnedClothingItem(authenticatedUserId, clothingItemId);
        clothingItemMapper.applyUpdates(entity, request, Instant.now());
        return toResponse(clothingItemRepository.save(entity));
    }

    public DeleteClothingItemResponse deleteClothingItem(UUID authenticatedUserId, UUID clothingItemId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        ClothingItemEntity entity = requireOwnedClothingItem(authenticatedUserId, clothingItemId);
        var blockers = referenceValidationService.findBlockingClothingItemReferences(clothingItemId);
        if (blockers.hasAny()) {
            LOGGER.info(
                "Closet deletion reference check: outfit blocking reference. userId={}, clothingItemId={}, blocked={}",
                authenticatedUserId,
                clothingItemId,
                blockers.outfit()
            );
            LOGGER.info(
                "Closet deletion reference check: post blocking reference. userId={}, clothingItemId={}, blocked={}",
                authenticatedUserId,
                clothingItemId,
                blockers.post()
            );
            LOGGER.info(
                "Closet deletion reference check: marketplace blocking reference. userId={}, clothingItemId={}, blocked={}",
                authenticatedUserId,
                clothingItemId,
                blockers.marketplace()
            );
            LOGGER.info(
                "Closet deletion reference check: recommendation historical reference. userId={}, clothingItemId={}, nonBlocking={}",
                authenticatedUserId,
                clothingItemId,
                blockers.recommendation()
            );
            throw new ApiException(
                "CLOTHING_ITEM_IN_USE",
                "Clothing item cannot be deleted while it is still referenced by other resources.",
                HttpStatus.CONFLICT
            );
        }
        if (blockers.recommendation()) {
            LOGGER.info(
                "Closet deletion allowed with recommendation historical reference. userId={}, clothingItemId={}",
                authenticatedUserId,
                clothingItemId
            );
        }

        clothingItemRepository.delete(entity);
        return new DeleteClothingItemResponse(true, clothingItemId);
    }

    public long countUserClothingItems(UUID userId) {
        return clothingItemRepository.countByUserId(userId);
    }

    public String findUserPreferredBrand(UUID userId) {
        return clothingItemRepository.findPreferredBrand(userId).orElse(null);
    }

    public String findUserPreferredColor(UUID userId) {
        return clothingItemRepository.findPreferredColor(userId).orElse(null);
    }

    public String resolveClientImageUrl(String imageUrl) {
        return mediaService.resolveClientMediaUrl(imageUrl);
    }

    private ClothingItemResponseData toResponse(ClothingItemEntity entity) {
        return clothingItemMapper.toResponse(
            entity,
            mediaService.resolveClientMediaUrl(entity.getImageUrl())
        );
    }

    private ClothingItemEntity requireOwnedClothingItem(UUID authenticatedUserId, UUID clothingItemId) {
        ClothingItemEntity entity = clothingItemRepository.findById(clothingItemId)
            .orElseThrow(() -> new ApiException(
                "CLOTHING_ITEM_NOT_FOUND",
                "Clothing item does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!entity.getUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "CLOTHING_ITEM_ACCESS_DENIED",
                "User does not own the clothing item.",
                HttpStatus.FORBIDDEN
            );
        }

        return entity;
    }
}
