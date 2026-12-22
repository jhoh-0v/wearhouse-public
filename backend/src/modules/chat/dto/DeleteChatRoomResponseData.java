package modules.chat.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;

public record DeleteChatRoomResponseData(
    UUID id,
    @JsonProperty("deleted")
    boolean deleted
) {
}
