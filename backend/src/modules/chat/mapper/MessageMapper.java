package modules.chat.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.chat.dto.MessageResponseData;
import modules.chat.dto.SendMessageRequest;
import modules.chat.entity.MessageEntity;
import org.springframework.stereotype.Component;

@Component
public class MessageMapper {

    public MessageEntity toNewEntity(UUID senderId, SendMessageRequest request, Instant now) {
        MessageEntity entity = new MessageEntity();
        entity.setId(UUID.randomUUID());
        entity.setChatRoomId(request.getChatRoomId());
        entity.setSenderId(senderId);
        entity.setContent(request.getContent());
        entity.setCreatedAt(now);
        return entity;
    }

    public MessageResponseData toResponse(MessageEntity entity) {
        return new MessageResponseData(
            entity.getId(),
            entity.getChatRoomId(),
            entity.getSenderId(),
            entity.getContent(),
            entity.getCreatedAt()
        );
    }
}
