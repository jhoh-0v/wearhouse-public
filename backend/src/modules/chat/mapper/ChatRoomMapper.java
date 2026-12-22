package modules.chat.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.chat.dto.ChatRoomResponseData;
import modules.chat.entity.ChatRoomEntity;
import org.springframework.stereotype.Component;

@Component
public class ChatRoomMapper {

    public ChatRoomEntity toNewEntity(UUID marketplaceItemId, UUID buyerId, UUID sellerId, Instant now) {
        ChatRoomEntity entity = new ChatRoomEntity();
        entity.setId(UUID.randomUUID());
        entity.setMarketplaceItemId(marketplaceItemId);
        entity.setBuyerId(buyerId);
        entity.setSellerId(sellerId);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        return entity;
    }

    public ChatRoomResponseData toResponse(ChatRoomEntity entity) {
        return new ChatRoomResponseData(
            entity.getId(),
            entity.getMarketplaceItemId(),
            entity.getBuyerId(),
            entity.getSellerId(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }
}
