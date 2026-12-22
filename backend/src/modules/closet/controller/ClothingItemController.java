package modules.closet.controller;

import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import modules.closet.dto.ClothingItemResponseData;
import modules.closet.dto.CreateClothingItemRequest;
import modules.closet.dto.DataResponse;
import modules.closet.dto.DeleteClothingItemResponse;
import modules.closet.dto.PaginatedResponse;
import modules.closet.dto.UpdateClothingItemRequest;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.service.ClothingItemService;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequestMapping("/closet/items")
public class ClothingItemController {

    private final ClothingItemService clothingItemService;

    public ClothingItemController(ClothingItemService clothingItemService) {
        this.clothingItemService = clothingItemService;
    }

    @PostMapping
    public DataResponse<ClothingItemResponseData> createClothingItem(
        @Valid @RequestBody CreateClothingItemRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(clothingItemService.createClothingItem(authenticatedUserId, request));
    }

    @PostMapping(value = "/upload", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public DataResponse<ClothingItemResponseData> uploadClothingItem(
        @RequestParam("image") MultipartFile image,
        @RequestParam(required = false) String title,
        @RequestParam(required = false) String category,
        @RequestParam(required = false) String season,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(clothingItemService.uploadClothingItem(
            authenticatedUserId,
            image,
            title,
            parseCategory(category),
            parseSeason(season),
            resolveRequestPartNames(httpServletRequest)
        ));
    }

    @GetMapping
    public PaginatedResponse<ClothingItemResponseData> getClothingItems(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        @RequestParam(required = false) String category,
        @RequestParam(required = false) String season,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return clothingItemService.listClothingItems(
            authenticatedUserId,
            page,
            pageSize,
            parseCategory(category),
            parseSeason(season)
        );
    }

    @GetMapping("/{clothingItemId}")
    public DataResponse<ClothingItemResponseData> getClothingItem(
        @PathVariable UUID clothingItemId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(clothingItemService.getClothingItem(authenticatedUserId, clothingItemId));
    }

    @PatchMapping("/{clothingItemId}")
    public DataResponse<ClothingItemResponseData> updateClothingItem(
        @PathVariable UUID clothingItemId,
        @Valid @RequestBody UpdateClothingItemRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(clothingItemService.updateClothingItem(authenticatedUserId, clothingItemId, request));
    }

    @DeleteMapping("/{clothingItemId}")
    public DataResponse<DeleteClothingItemResponse> deleteClothingItem(
        @PathVariable UUID clothingItemId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(clothingItemService.deleteClothingItem(authenticatedUserId, clothingItemId));
    }

    private ClothingCategory parseCategory(String value) {
        if (value == null) {
            return null;
        }

        try {
            return ClothingCategory.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private ClothingSeason parseSeason(String value) {
        if (value == null) {
            return null;
        }

        try {
            return ClothingSeason.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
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
}
