package modules.chat.websocket;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ChatRealtimeProperties;
import modules.chat.dto.ChatRealtimeMessageEvent;
import modules.chat.dto.MessageResponseData;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "wearhouse.chat.realtime", name = "backplane", havingValue = "redis")
public class RedisChatRealtimePublisher implements ChatRealtimePublisher {

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final ChatRealtimeProperties properties;

    public RedisChatRealtimePublisher(
        StringRedisTemplate redisTemplate,
        ObjectMapper objectMapper,
        ChatRealtimeProperties properties
    ) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Override
    public void publishMessageCreated(MessageResponseData message) {
        try {
            redisTemplate.convertAndSend(
                properties.getRedisChannel(),
                objectMapper.writeValueAsString(ChatRealtimeMessageEvent.messageCreated(message))
            );
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Failed to serialize realtime chat event.", exception);
        }
    }
}
