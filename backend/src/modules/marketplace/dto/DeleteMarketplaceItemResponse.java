package modules.marketplace.dto;

import java.util.UUID;

public record DeleteMarketplaceItemResponse(
    boolean deleted,
    UUID id
) {
}
