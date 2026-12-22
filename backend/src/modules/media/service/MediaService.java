package modules.media.service;

import com.wearhouse.backend.config.ApiException;
import java.io.ByteArrayInputStream;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.community.service.PostMediaAccessService;
import modules.media.dto.MediaAssetResponseData;
import modules.media.dto.PaginatedResponse;
import modules.media.dto.PaginationData;
import modules.media.entity.MediaAssetEntity;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import modules.media.mapper.MediaAssetMapper;
import modules.media.repository.MediaAssetRepository;
import modules.media.repository.MediaAssetSpecifications;
import modules.media.validator.MediaUploadValidator;
import modules.reference.service.ReferenceValidationService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.util.StringUtils;

@Service
public class MediaService {

    private static final Logger log = LoggerFactory.getLogger(MediaService.class);

    private final MediaAssetRepository mediaAssetRepository;
    private final MediaAssetMapper mediaAssetMapper;
    private final MediaUploadValidator mediaUploadValidator;
    private final ReferenceValidationService referenceValidationService;
    private final MediaStorageClient mediaStorageClient;
    private final PostMediaAccessService postMediaAccessService;

    public MediaService(
        MediaAssetRepository mediaAssetRepository,
        MediaAssetMapper mediaAssetMapper,
        MediaUploadValidator mediaUploadValidator,
        ReferenceValidationService referenceValidationService,
        MediaStorageClient mediaStorageClient,
        PostMediaAccessService postMediaAccessService
    ) {
        this.mediaAssetRepository = mediaAssetRepository;
        this.mediaAssetMapper = mediaAssetMapper;
        this.mediaUploadValidator = mediaUploadValidator;
        this.referenceValidationService = referenceValidationService;
        this.mediaStorageClient = mediaStorageClient;
        this.postMediaAccessService = postMediaAccessService;
    }

    public MediaAssetResponseData uploadMedia(
        UUID authenticatedUserId,
        String mediaTypeValue,
        MultipartFile file,
        Set<String> requestPartNames
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        mediaUploadValidator.validate(mediaTypeValue, file, requestPartNames);

        try {
            StoredMediaUpload storedMediaUpload = storeImage(
                authenticatedUserId,
                file,
                requestPartNames,
                mediaTypeValue,
                false,
                MediaStorageNamespace.UPLOADS
            );
            return mediaAssetMapper.toResponse(storedMediaUpload.entity());
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_UPLOAD_FAILED",
                "File upload failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    public ClosetMediaUploadResult uploadClothingImage(
        UUID authenticatedUserId,
        MultipartFile file,
        Set<String> requestPartNames
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        try {
            StoredMediaUpload storedMediaUpload = storeImage(
                authenticatedUserId,
                file,
                requestPartNames,
                MediaType.image.name(),
                true,
                MediaStorageNamespace.CLOSET
            );
            return new ClosetMediaUploadResult(
                storedMediaUpload.entity().getId(),
                storedMediaUpload.stableStorageUrl()
            );
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_UPLOAD_FAILED",
                "File upload failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    public void validateClothingImageUpload(MultipartFile file, Set<String> requestPartNames) {
        mediaUploadValidator.validateClosetUpload(file, requestPartNames);
    }

    public ProfileImageUploadResult uploadProfileImage(
        UUID authenticatedUserId,
        MultipartFile file,
        Set<String> requestPartNames
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        try {
            mediaUploadValidator.validateProfileImageUpload(file, requestPartNames);
            StoredMediaUpload storedMediaUpload = storeValidatedImage(
                authenticatedUserId,
                file,
                MediaStorageNamespace.PROFILE
            );
            return new ProfileImageUploadResult(
                storedMediaUpload.entity().getId(),
                storedMediaUpload.stableStorageUrl()
            );
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_UPLOAD_FAILED",
                "File upload failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    public MediaAssetResponseData createGeneratedPreview(
        UUID authenticatedUserId,
        String mimeType,
        byte[] content
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        try {
            mediaUploadValidator.validateDecodedImage(mimeType, content);
            UUID mediaAssetId = UUID.randomUUID();
            MediaStorageClient.StoredObject storedObject = mediaStorageClient.upload(
                MediaStorageNamespace.VIRTUAL_TRY_ON,
                mediaAssetId,
                mimeType,
                content
            );
            ImageDimensions imageDimensions = extractImageDimensions(content);
            MediaAssetEntity entity = mediaAssetMapper.toNewEntity(
                mediaAssetId,
                authenticatedUserId,
                storedObject.signedStorageUrl(),
                mimeType,
                imageDimensions.width(),
                imageDimensions.height(),
                Instant.now()
            );
            return mediaAssetMapper.toResponse(saveMediaAssetWithCleanup(entity, storedObject.stableStorageUrl()));
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "INTERNAL_SERVER_ERROR",
                "Unexpected server error.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    public PaginatedResponse<MediaAssetResponseData> listMedia(
        UUID authenticatedUserId,
        int page,
        int pageSize,
        MediaStatus status,
        MediaType mediaType
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Specification<MediaAssetEntity> specification = Specification
            .where(MediaAssetSpecifications.ownedBy(authenticatedUserId))
            .and(MediaAssetSpecifications.hasStatus(status))
            .and(MediaAssetSpecifications.hasMediaType(mediaType));

        Page<MediaAssetEntity> resultPage = mediaAssetRepository.findAll(
            specification,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        List<MediaAssetResponseData> items = resultPage.getContent()
            .stream()
            .map(this::toResponseWithSignedUrl)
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

    public MediaAssetResponseData getMedia(UUID authenticatedUserId, UUID mediaAssetId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        return toResponseWithSignedUrl(requireReadableMediaAsset(authenticatedUserId, mediaAssetId));
    }

    public String resolveClientMediaUrl(String stableMediaUrl) {
        if (!StringUtils.hasText(stableMediaUrl)) {
            return stableMediaUrl;
        }

        String normalizedMediaUrl = stableMediaUrl.trim();
        if (normalizedMediaUrl.startsWith("s3://")) {
            return mediaStorageClient.regenerateSignedUrl(normalizedMediaUrl);
        }

        return normalizedMediaUrl;
    }

    private MediaAssetResponseData toResponseWithSignedUrl(MediaAssetEntity entity) {
        return mediaAssetMapper.toResponse(
            entity,
            mediaStorageClient.regenerateSignedUrl(entity.getStorageUrl())
        );
    }

    private MediaAssetEntity requireReadableMediaAsset(UUID authenticatedUserId, UUID mediaAssetId) {
        MediaAssetEntity entity = mediaAssetRepository.findById(mediaAssetId)
            .orElseThrow(() -> new ApiException(
                "MEDIA_NOT_FOUND",
                "Media asset does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (entity.getOwnerUserId().equals(authenticatedUserId)) {
            return entity;
        }

        boolean isActivePublicPostMedia = entity.getStatus() == MediaStatus.active
            && postMediaAccessService.isReferencedByActivePublicPost(mediaAssetId);

        if (!isActivePublicPostMedia) {
            throw new ApiException(
                "MEDIA_ACCESS_DENIED",
                "User cannot access the media asset.",
                HttpStatus.FORBIDDEN
            );
        }

        return entity;
    }

    private ImageDimensions extractImageDimensions(byte[] content) {
        try {
            var bufferedImage = ImageIO.read(new ByteArrayInputStream(content));
            if (bufferedImage == null) {
                return new ImageDimensions(null, null);
            }

            return new ImageDimensions(bufferedImage.getWidth(), bufferedImage.getHeight());
        } catch (Exception exception) {
            return new ImageDimensions(null, null);
        }
    }

    public record ImageDimensions(Integer width, Integer height) {
    }

    public record ClosetMediaUploadResult(UUID mediaAssetId, String stableStorageUrl) {
    }

    public record ProfileImageUploadResult(UUID mediaAssetId, String stableStorageUrl) {
    }

    private StoredMediaUpload storeImage(
        UUID authenticatedUserId,
        MultipartFile file,
        Set<String> requestPartNames,
        String mediaTypeValue,
        boolean closetUpload,
        MediaStorageNamespace storageNamespace
    ) throws Exception {
        if (closetUpload) {
            mediaUploadValidator.validateClosetUpload(file, requestPartNames);
        } else {
            mediaUploadValidator.validate(mediaTypeValue, file, requestPartNames);
        }

        return storeValidatedImage(authenticatedUserId, file, storageNamespace);
    }

    private StoredMediaUpload storeValidatedImage(
        UUID authenticatedUserId,
        MultipartFile file,
        MediaStorageNamespace storageNamespace
    ) throws Exception {

        UUID mediaAssetId = UUID.randomUUID();
        byte[] content = file.getBytes();
        mediaUploadValidator.validateDecodedImage(file.getContentType(), content);
        MediaStorageClient.StoredObject storedObject = mediaStorageClient.upload(
            storageNamespace,
            mediaAssetId,
            file.getContentType(),
            content
        );
        ImageDimensions imageDimensions = extractImageDimensions(content);
        MediaAssetEntity entity = mediaAssetMapper.toNewEntity(
            mediaAssetId,
            authenticatedUserId,
            storedObject.signedStorageUrl(),
            file.getContentType(),
            imageDimensions.width(),
            imageDimensions.height(),
            Instant.now()
        );
        MediaAssetEntity savedEntity = saveMediaAssetWithCleanup(entity, storedObject.stableStorageUrl());
        return new StoredMediaUpload(savedEntity, storedObject.stableStorageUrl());
    }

    private MediaAssetEntity saveMediaAssetWithCleanup(MediaAssetEntity entity, String stableStorageUrl) {
        try {
            return mediaAssetRepository.save(entity);
        } catch (RuntimeException exception) {
            try {
                mediaStorageClient.delete(stableStorageUrl);
            } catch (RuntimeException cleanupException) {
                log.error(
                    "CRITICAL_ORPHAN_ALERT media storage cleanup failed after persistence failure. mediaAssetId={}, storageUrl={}, originalExceptionType={}, cleanupExceptionType={}",
                    entity.getId(),
                    stableStorageUrl,
                    exception.getClass().getName(),
                    cleanupException.getClass().getName(),
                    cleanupException
                );
            }
            throw exception;
        }
    }

    private record StoredMediaUpload(MediaAssetEntity entity, String stableStorageUrl) {
    }
}
