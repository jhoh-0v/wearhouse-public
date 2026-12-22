package modules.chat.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public class CreateChatRoomRequest {

    @NotNull
    private UUID marketplaceItemId;

    public UUID getMarketplaceItemId() {
        return marketplaceItemId;
    }

    public void setMarketplaceItemId(UUID marketplaceItemId) {
        this.marketplaceItemId = marketplaceItemId;
    }
}
