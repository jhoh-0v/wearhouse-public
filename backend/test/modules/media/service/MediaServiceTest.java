package modules.media.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.wearhouse.backend.config.ApiException;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.community.service.PostMediaAccessService;
import modules.media.entity.MediaAssetEntity;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import modules.media.mapper.MediaAssetMapper;
import modules.media.repository.MediaAssetRepository;
import modules.media.validator.MediaUploadValidator;
import modules.reference.service.ReferenceValidationService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class MediaServiceTest {

    @Test
    void cleansUpUploadedStorageWhenPersistenceFails() throws Exception {
        MediaAssetRepository mediaAssetRepository = mock(MediaAssetRepository.class);
        MediaAssetMapper mediaAssetMapper = new MediaAssetMapper();
        MediaUploadValidator mediaUploadValidator = new MediaUploadValidator();
        ReferenceValidationService referenceValidationService = mock(ReferenceValidationService.class);
        MediaStorageClient mediaStorageClient = mock(MediaStorageClient.class);
        PostMediaAccessService postMediaAccessService = mock(PostMediaAccessService.class);
        MediaService service = new MediaService(
            mediaAssetRepository,
            mediaAssetMapper,
            mediaUploadValidator,
            referenceValidationService,
            mediaStorageClient,
            postMediaAccessService
        );

        UUID userId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile("file", "avatar.jpg", "image/jpeg", jpegBytes());
        when(mediaStorageClient.upload(any(), any(), any(), any())).thenReturn(
            new MediaStorageClient.StoredObject("s3://wearhouse-storage/media/uploads/2026/06/02/orphan.jpg", "https://example.com/orphan.jpg")
        );
        when(mediaAssetRepository.save(any())).thenThrow(new RuntimeException("db-down"));
        doNothing().when(referenceValidationService).validateAuthenticatedUserExists(userId);

        ApiException exception = (ApiException) org.junit.jupiter.api.Assertions.assertThrows(
            RuntimeException.class,
            () -> service.uploadMedia(userId, "image", file, Set.of("file", "media_type"))
        );

        assertThat(exception.getErrorCode()).isEqualTo("MEDIA_UPLOAD_FAILED");
        verify(mediaStorageClient).delete("s3://wearhouse-storage/media/uploads/2026/06/02/orphan.jpg");
    }

    @Test
    void allowsNonOwnerToReadActivePublicPostMedia() {
        MediaAssetRepository mediaAssetRepository = mock(MediaAssetRepository.class);
        MediaStorageClient mediaStorageClient = mock(MediaStorageClient.class);
        ReferenceValidationService referenceValidationService = mock(ReferenceValidationService.class);
        PostMediaAccessService postMediaAccessService = mock(PostMediaAccessService.class);
        MediaService service = service(
            mediaAssetRepository,
            referenceValidationService,
            mediaStorageClient,
            postMediaAccessService
        );

        UUID mediaAssetId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        MediaAssetEntity entity = mediaAsset(mediaAssetId, ownerId, MediaStatus.active);

        when(mediaAssetRepository.findById(mediaAssetId)).thenReturn(Optional.of(entity));
        doNothing().when(referenceValidationService).validateAuthenticatedUserExists(viewerId);
        when(postMediaAccessService.isReferencedByActivePublicPost(mediaAssetId)).thenReturn(true);
        when(mediaStorageClient.regenerateSignedUrl(entity.getStorageUrl())).thenReturn("/media/local/public.jpg");

        assertThat(service.getMedia(viewerId, mediaAssetId).storageUrl()).isEqualTo("/media/local/public.jpg");
    }

    @Test
    void deniesNonOwnerWhenMediaIsNotPublicPostMedia() {
        MediaAssetRepository mediaAssetRepository = mock(MediaAssetRepository.class);
        MediaStorageClient mediaStorageClient = mock(MediaStorageClient.class);
        ReferenceValidationService referenceValidationService = mock(ReferenceValidationService.class);
        PostMediaAccessService postMediaAccessService = mock(PostMediaAccessService.class);
        MediaService service = service(
            mediaAssetRepository,
            referenceValidationService,
            mediaStorageClient,
            postMediaAccessService
        );

        UUID mediaAssetId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        MediaAssetEntity entity = mediaAsset(mediaAssetId, ownerId, MediaStatus.active);

        when(mediaAssetRepository.findById(mediaAssetId)).thenReturn(Optional.of(entity));
        doNothing().when(referenceValidationService).validateAuthenticatedUserExists(viewerId);
        when(postMediaAccessService.isReferencedByActivePublicPost(mediaAssetId)).thenReturn(false);

        assertThatThrownBy(() -> service.getMedia(viewerId, mediaAssetId))
            .isInstanceOf(ApiException.class)
            .extracting("errorCode")
            .isEqualTo("MEDIA_ACCESS_DENIED");
    }

    private MediaService service(
        MediaAssetRepository mediaAssetRepository,
        ReferenceValidationService referenceValidationService,
        MediaStorageClient mediaStorageClient,
        PostMediaAccessService postMediaAccessService
    ) {
        return new MediaService(
            mediaAssetRepository,
            new MediaAssetMapper(),
            new MediaUploadValidator(),
            referenceValidationService,
            mediaStorageClient,
            postMediaAccessService
        );
    }

    private MediaAssetEntity mediaAsset(UUID mediaAssetId, UUID ownerId, MediaStatus status) {
        MediaAssetEntity entity = new MediaAssetEntity();
        entity.setId(mediaAssetId);
        entity.setOwnerUserId(ownerId);
        entity.setMediaType(MediaType.image);
        entity.setStorageUrl("/media/local/source.jpg");
        entity.setMimeType("image/jpeg");
        entity.setCreatedAt(Instant.now());
        entity.setStatus(status);
        return entity;
    }

    private byte[] jpegBytes() throws Exception {
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.BLACK.getRGB());
        image.setRGB(1, 1, Color.WHITE.getRGB());

        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", outputStream);
        return outputStream.toByteArray();
    }
}
