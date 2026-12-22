package modules.chat.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.wearhouse.backend.config.ChatRealtimeProperties;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;
import modules.chat.dto.ChatRealtimeMessageEvent;
import modules.chat.dto.MessageResponseData;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.core.StringRedisTemplate;

class RedisChatRealtimeBackplaneTest {

    @Test
    void publisherPublishesCanonicalMessageCreatedEvent() throws Exception {
        StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
        ChatRealtimeProperties properties = new ChatRealtimeProperties();
        properties.setRedisChannel("wearhouse.test.chat.events");
        ObjectMapper objectMapper = objectMapper();
        RedisChatRealtimePublisher publisher = new RedisChatRealtimePublisher(
            redisTemplate,
            objectMapper,
            properties
        );
        MessageResponseData message = message();

        publisher.publishMessageCreated(message);

        ArgumentCaptor<String> payloadCaptor = ArgumentCaptor.forClass(String.class);
        verify(redisTemplate).convertAndSend(eq("wearhouse.test.chat.events"), payloadCaptor.capture());
        JsonNode event = objectMapper.readTree(payloadCaptor.getValue());
        assertThat(event.path("event").asText()).isEqualTo("chat_message_created");
        assertThat(event.path("data").path("id").asText()).isEqualTo(message.id().toString());
        assertThat(event.path("data").path("chat_room_id").asText()).isEqualTo(message.chatRoomId().toString());
        assertThat(event.path("data").path("sender_id").asText()).isEqualTo(message.senderId().toString());
        assertThat(event.path("data").path("content").asText()).isEqualTo(message.content());
        assertThat(event.path("data").path("created_at").asText()).isEqualTo("2025-01-05T10:30:00Z");
    }

    @Test
    void subscriberBroadcastsMessageCreatedEventFromRedis() throws Exception {
        ObjectMapper objectMapper = objectMapper();
        ChatWebSocketSessionRegistry sessionRegistry = mock(ChatWebSocketSessionRegistry.class);
        RedisChatRealtimeSubscriber subscriber = new RedisChatRealtimeSubscriber(objectMapper, sessionRegistry);
        MessageResponseData message = message();
        Message redisMessage = mock(Message.class);
        when(redisMessage.getBody()).thenReturn(
            objectMapper.writeValueAsString(ChatRealtimeMessageEvent.messageCreated(message))
                .getBytes(StandardCharsets.UTF_8)
        );

        subscriber.onMessage(redisMessage, null);

        ArgumentCaptor<MessageResponseData> messageCaptor = ArgumentCaptor.forClass(MessageResponseData.class);
        verify(sessionRegistry).broadcastMessageCreated(messageCaptor.capture());
        assertThat(messageCaptor.getValue()).isEqualTo(message);
    }

    private ObjectMapper objectMapper() {
        return new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE);
    }

    private MessageResponseData message() {
        return new MessageResponseData(
            UUID.fromString("6f1b714f-efaf-44e6-8f65-8a778ab4c001"),
            UUID.fromString("f7cb6508-f0b7-4b3c-b108-08634f4454b2"),
            UUID.fromString("443f024a-ef9a-452c-b8e4-5364a4d730e1"),
            "Realtime test message",
            Instant.parse("2025-01-05T10:30:00Z")
        );
    }
}
