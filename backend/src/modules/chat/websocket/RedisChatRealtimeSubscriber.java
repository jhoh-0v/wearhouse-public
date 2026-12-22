package modules.chat.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import modules.chat.dto.ChatRealtimeMessageEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "wearhouse.chat.realtime", name = "backplane", havingValue = "redis")
public class RedisChatRealtimeSubscriber implements MessageListener {

    private static final Logger LOGGER = LoggerFactory.getLogger(RedisChatRealtimeSubscriber.class);

    private final ObjectMapper objectMapper;
    private final ChatWebSocketSessionRegistry sessionRegistry;

    public RedisChatRealtimeSubscriber(
        ObjectMapper objectMapper,
        ChatWebSocketSessionRegistry sessionRegistry
    ) {
        this.objectMapper = objectMapper;
        this.sessionRegistry = sessionRegistry;
    }

    @Override
    public void onMessage(Message message, byte[] pattern) {
        try {
            String payload = new String(message.getBody(), StandardCharsets.UTF_8);
            ChatRealtimeMessageEvent event = objectMapper.readValue(payload, ChatRealtimeMessageEvent.class);
            if ("chat_message_created".equals(event.event()) && event.data() != null) {
                sessionRegistry.broadcastMessageCreated(event.data());
            }
        } catch (Exception exception) {
            LOGGER.warn("Failed to deliver realtime chat event from Redis backplane.", exception);
        }
    }
}
