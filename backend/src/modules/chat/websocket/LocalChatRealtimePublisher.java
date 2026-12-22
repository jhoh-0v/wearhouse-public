package modules.chat.websocket;

import modules.chat.dto.MessageResponseData;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(
    prefix = "wearhouse.chat.realtime",
    name = "backplane",
    havingValue = "local",
    matchIfMissing = true
)
public class LocalChatRealtimePublisher implements ChatRealtimePublisher {

    private final ChatWebSocketSessionRegistry sessionRegistry;

    public LocalChatRealtimePublisher(ChatWebSocketSessionRegistry sessionRegistry) {
        this.sessionRegistry = sessionRegistry;
    }

    @Override
    public void publishMessageCreated(MessageResponseData message) {
        sessionRegistry.broadcastMessageCreated(message);
    }
}
