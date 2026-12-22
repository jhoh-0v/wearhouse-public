package modules.outfit.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.outfit.dto.CreateOutfitRequest;
import modules.outfit.dto.DeleteOutfitResponse;
import modules.outfit.dto.OutfitResponseData;
import modules.outfit.dto.PaginatedResponse;
import modules.outfit.dto.PaginationData;
import modules.outfit.entity.OutfitEntity;
import modules.outfit.mapper.OutfitMapper;
import modules.outfit.repository.OutfitRepository;
import modules.reference.service.ReferenceValidationService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class OutfitService {

    private static final Logger LOGGER = LoggerFactory.getLogger(OutfitService.class);

    private final OutfitRepository outfitRepository;
    private final OutfitMapper outfitMapper;
    private final ReferenceValidationService referenceValidationService;

    public OutfitService(
        OutfitRepository outfitRepository,
        OutfitMapper outfitMapper,
        ReferenceValidationService referenceValidationService
    ) {
        this.outfitRepository = outfitRepository;
        this.outfitMapper = outfitMapper;
        this.referenceValidationService = referenceValidationService;
    }

    public OutfitResponseData createOutfit(UUID authenticatedUserId, CreateOutfitRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        referenceValidationService.validateClothingItemsOwnedByUser(
            authenticatedUserId,
            request.getClothingItemIds()
        );
        if (request.getPreviewMediaAssetId() != null) {
            referenceValidationService.validateOptionalReferences(null, null, List.of(request.getPreviewMediaAssetId()));
        }

        OutfitEntity entity = outfitMapper.toNewEntity(authenticatedUserId, request, Instant.now());
        return outfitMapper.toResponse(outfitRepository.save(entity));
    }

    public OutfitResponseData getOutfit(UUID authenticatedUserId, UUID outfitId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        return outfitMapper.toResponse(requireOwnedOutfit(authenticatedUserId, outfitId));
    }

    public PaginatedResponse<OutfitResponseData> listOutfits(UUID authenticatedUserId, int page, int pageSize) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<OutfitEntity> resultPage = outfitRepository.findByUserId(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        List<OutfitResponseData> items = resultPage.getContent()
            .stream()
            .map(outfitMapper::toResponse)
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

    public DeleteOutfitResponse deleteOutfit(UUID authenticatedUserId, UUID outfitId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        OutfitEntity entity = requireOwnedOutfit(authenticatedUserId, outfitId);
        var blockers = referenceValidationService.findBlockingOutfitReferences(outfitId);
        if (blockers.hasAny()) {
            LOGGER.info(
                "Outfit deletion blocked by post reference. userId={}, outfitId={}, blocked={}",
                authenticatedUserId,
                outfitId,
                blockers.post()
            );
            LOGGER.info(
                "Outfit deletion blocked by recommendation reference. userId={}, outfitId={}, blocked={}",
                authenticatedUserId,
                outfitId,
                blockers.recommendation()
            );
            throw new ApiException(
                "OUTFIT_IN_USE",
                "Outfit cannot be deleted while it is still referenced by other resources.",
                HttpStatus.CONFLICT
            );
        }

        outfitRepository.delete(entity);
        return new DeleteOutfitResponse(true, outfitId);
    }

    public long countUserOutfits(UUID userId) {
        return outfitRepository.countByUserId(userId);
    }

    public String findLatestUserOutfitName(UUID userId) {
        return outfitRepository.findFirstByUserIdOrderByCreatedAtDesc(userId)
            .map(OutfitEntity::getName)
            .orElse(null);
    }

    private OutfitEntity requireOwnedOutfit(UUID authenticatedUserId, UUID outfitId) {
        OutfitEntity entity = outfitRepository.findById(outfitId)
            .orElseThrow(() -> new ApiException(
                "OUTFIT_NOT_FOUND",
                "Outfit does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!entity.getUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "OUTFIT_ACCESS_DENIED",
                "User does not own the outfit.",
                HttpStatus.FORBIDDEN
            );
        }

        return entity;
    }
}
