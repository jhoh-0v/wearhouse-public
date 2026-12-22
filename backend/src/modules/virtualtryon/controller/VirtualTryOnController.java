package modules.virtualtryon.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import modules.media.dto.MediaAssetResponseData;
import modules.virtualtryon.dto.CreatePreviewRequest;
import modules.virtualtryon.dto.DataResponse;
import modules.virtualtryon.service.VirtualTryOnService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/virtual-tryon")
public class VirtualTryOnController {

    private final VirtualTryOnService virtualTryOnService;

    public VirtualTryOnController(VirtualTryOnService virtualTryOnService) {
        this.virtualTryOnService = virtualTryOnService;
    }

    @PostMapping("/previews")
    public DataResponse<MediaAssetResponseData> createPreview(
        @Valid @RequestBody CreatePreviewRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(virtualTryOnService.createPreview(authenticatedUserId, request));
    }
}
