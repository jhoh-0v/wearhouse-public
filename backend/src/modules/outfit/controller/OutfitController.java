package modules.outfit.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.outfit.dto.CreateOutfitRequest;
import modules.outfit.dto.DataResponse;
import modules.outfit.dto.DeleteOutfitResponse;
import modules.outfit.dto.OutfitResponseData;
import modules.outfit.dto.PaginatedResponse;
import modules.outfit.service.OutfitService;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/outfits")
public class OutfitController {

    private final OutfitService outfitService;

    public OutfitController(OutfitService outfitService) {
        this.outfitService = outfitService;
    }

    @PostMapping
    public DataResponse<OutfitResponseData> createOutfit(
        @Valid @RequestBody CreateOutfitRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(outfitService.createOutfit(authenticatedUserId, request));
    }

    @GetMapping
    public PaginatedResponse<OutfitResponseData> getOutfits(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return outfitService.listOutfits(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/{outfitId}")
    public DataResponse<OutfitResponseData> getOutfit(
        @PathVariable UUID outfitId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(outfitService.getOutfit(authenticatedUserId, outfitId));
    }

    @DeleteMapping("/{outfitId}")
    public DataResponse<DeleteOutfitResponse> deleteOutfit(
        @PathVariable UUID outfitId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(outfitService.deleteOutfit(authenticatedUserId, outfitId));
    }
}
