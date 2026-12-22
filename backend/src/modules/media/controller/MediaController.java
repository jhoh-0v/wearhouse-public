package modules.media.controller;

import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Min;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import modules.media.dto.DataResponse;
import modules.media.dto.MediaAssetResponseData;
import modules.media.dto.PaginatedResponse;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import modules.media.service.MediaService;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequestMapping("/media")
public class MediaController {

    private final MediaService mediaService;

    public MediaController(MediaService mediaService) {
        this.mediaService = mediaService;
    }

    @PostMapping(value = "/upload", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public DataResponse<MediaAssetResponseData> uploadMedia(
        @RequestParam("file") MultipartFile file,
        @RequestParam(name = "media_type") String mediaType,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(
            mediaService.uploadMedia(authenticatedUserId, mediaType, file, resolveRequestPartNames(httpServletRequest))
        );
    }

    @GetMapping
    public PaginatedResponse<MediaAssetResponseData> getMedia(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        @RequestParam(required = false) String status,
        @RequestParam(name = "media_type", required = false) String mediaType,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return mediaService.listMedia(
            authenticatedUserId,
            page,
            pageSize,
            parseStatus(status),
            parseMediaType(mediaType)
        );
    }

    @GetMapping("/{mediaAssetId}")
    public DataResponse<MediaAssetResponseData> getMediaAsset(
        @PathVariable UUID mediaAssetId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(mediaService.getMedia(authenticatedUserId, mediaAssetId));
    }

    private Set<String> resolveRequestPartNames(HttpServletRequest request) {
        try {
            Collection<jakarta.servlet.http.Part> parts = request.getParts();
            return parts.stream()
                .map(jakarta.servlet.http.Part::getName)
                .collect(Collectors.toSet());
        } catch (Exception exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private MediaStatus parseStatus(String value) {
        if (value == null) {
            return null;
        }

        try {
            return MediaStatus.valueOf(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private MediaType parseMediaType(String value) {
        if (value == null) {
            return null;
        }

        try {
            return MediaType.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }
}
