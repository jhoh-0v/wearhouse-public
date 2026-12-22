package modules.marketplace.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.marketplace.dto.CreateMarketplaceItemRequest;
import modules.marketplace.dto.DataResponse;
import modules.marketplace.dto.DeleteMarketplaceItemResponse;
import modules.marketplace.dto.MarketplaceItemResponseData;
import modules.marketplace.dto.PaginatedResponse;
import modules.marketplace.dto.UpdateMarketplaceItemRequest;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceStatus;
import modules.marketplace.service.MarketplaceService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequestMapping("/marketplace/items")
public class MarketplaceController {

    private final MarketplaceService marketplaceService;

    public MarketplaceController(MarketplaceService marketplaceService) {
        this.marketplaceService = marketplaceService;
    }

    @PostMapping
    public DataResponse<MarketplaceItemResponseData> createMarketplaceItem(
        @Valid @RequestBody CreateMarketplaceItemRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(marketplaceService.createMarketplaceItem(authenticatedUserId, request));
    }

    @PostMapping(value = "/upload", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public DataResponse<MarketplaceItemResponseData> createMarketplaceItemFromUpload(
        @RequestParam("image") MultipartFile image,
        @RequestParam @NotBlank String title,
        @RequestParam(required = false) String description,
        @RequestParam @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal price,
        @RequestParam @NotBlank @Pattern(regexp = "^[A-Z]{3}$") String currency,
        @RequestParam @NotNull MarketplaceCondition condition,
        @RequestParam(required = false) String category,
        @RequestParam(required = false) String season,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        CreateMarketplaceItemRequest listingRequest = new CreateMarketplaceItemRequest();
        listingRequest.setTitle(title.trim());
        listingRequest.setDescription(description == null || description.trim().isEmpty() ? null : description.trim());
        listingRequest.setPrice(price);
        listingRequest.setCurrency(currency.trim().toUpperCase());
        listingRequest.setCondition(condition);

        return new DataResponse<>(marketplaceService.createMarketplaceItemFromUpload(
            authenticatedUserId,
            image,
            parseCategory(category),
            parseSeason(season),
            resolveClosetUploadPartNames(httpServletRequest),
            listingRequest
        ));
    }

    @GetMapping
    public PaginatedResponse<MarketplaceItemResponseData> getMarketplaceItems(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        @RequestParam(required = false) MarketplaceStatus status,
        @RequestParam(name = "seller_user_id", required = false) UUID sellerUserId,
        @RequestParam(required = false) MarketplaceCondition condition,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return marketplaceService.listMarketplaceItems(
            authenticatedUserId,
            page,
            pageSize,
            status,
            sellerUserId,
            condition
        );
    }

    @GetMapping("/{marketplaceItemId}")
    public DataResponse<MarketplaceItemResponseData> getMarketplaceItem(
        @PathVariable UUID marketplaceItemId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(marketplaceService.getMarketplaceItem(authenticatedUserId, marketplaceItemId));
    }

    @PatchMapping("/{marketplaceItemId}")
    public DataResponse<MarketplaceItemResponseData> updateMarketplaceItem(
        @PathVariable UUID marketplaceItemId,
        @Valid @RequestBody UpdateMarketplaceItemRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(marketplaceService.updateMarketplaceItem(authenticatedUserId, marketplaceItemId, request));
    }

    @DeleteMapping("/{marketplaceItemId}")
    public DataResponse<DeleteMarketplaceItemResponse> deleteMarketplaceItem(
        @PathVariable UUID marketplaceItemId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(marketplaceService.deleteMarketplaceItem(authenticatedUserId, marketplaceItemId));
    }

    private ClothingCategory parseCategory(String value) {
        if (value == null) {
            return null;
        }

        try {
            return ClothingCategory.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new com.wearhouse.backend.config.ApiException(
                "INVALID_REQUEST",
                "Request payload is invalid.",
                org.springframework.http.HttpStatus.BAD_REQUEST
            );
        }
    }

    private ClothingSeason parseSeason(String value) {
        if (value == null) {
            return null;
        }

        try {
            return ClothingSeason.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new com.wearhouse.backend.config.ApiException(
                "INVALID_REQUEST",
                "Request payload is invalid.",
                org.springframework.http.HttpStatus.BAD_REQUEST
            );
        }
    }

    private Set<String> resolveClosetUploadPartNames(HttpServletRequest request) {
        try {
            Collection<jakarta.servlet.http.Part> parts = request.getParts();
            Set<String> requestPartNames = parts.stream()
                .map(jakarta.servlet.http.Part::getName)
                .collect(Collectors.toSet());
            Set<String> closetPartNames = new java.util.LinkedHashSet<>();
            closetPartNames.add("image");
            if (requestPartNames.contains("category")) {
                closetPartNames.add("category");
            }
            if (requestPartNames.contains("season")) {
                closetPartNames.add("season");
            }
            return closetPartNames;
        } catch (Exception exception) {
            throw new com.wearhouse.backend.config.ApiException(
                "INVALID_REQUEST",
                "Request payload is invalid.",
                org.springframework.http.HttpStatus.BAD_REQUEST
            );
        }
    }
}
