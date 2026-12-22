package modules.chat.websocket;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import modules.chat.dto.ChatRealtimeMessageEvent;
import modules.chat.dto.MessageResponseData;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

@Component
public class ChatWebSocketSessionRegistry {

    private final ObjectMapper objectMapper;
    private final ConcurrentMap<UUID, Set<WebSocketSession>> sessionsByChatRoomId = new ConcurrentHashMap<>();

    public ChatWebSocketSessionRegistry(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public void subscribe(WebSocketSession session, UUID chatRoomId) {
        subscribedChatRoomIds(session).add(chatRoomId);
        sessionsByChatRoomId
            .computeIfAbsent(chatRoomId, ignored -> ConcurrentHashMap.newKeySet())
            .add(session);
    }

    public void unsubscribe(WebSocketSession session) {
        Set<UUID> chatRoomIds = subscribedChatRoomIds(session);
        if (chatRoomIds.isEmpty()) {
            return;
        }

        chatRoomIds.forEach((chatRoomId) -> {
            Set<WebSocketSession> sessions = sessionsByChatRoomId.get(chatRoomId);
            if (sessions == null) {
                return;
            }

            sessions.remove(session);
            if (sessions.isEmpty()) {
                sessionsByChatRoomId.remove(chatRoomId, sessions);
            }
        });
        chatRoomIds.clear();
    }

    public void broadcastMessageCreated(MessageResponseData message) {
        Set<WebSocketSession> sessions = sessionsByChatRoomId.get(message.chatRoomId());
        if (sessions == null || sessions.isEmpty()) {
            return;
        }

        TextMessage textMessage;
        try {
            textMessage = new TextMessage(objectMapper.writeValueAsString(
                ChatRealtimeMessageEvent.messageCreated(message)
            ));
        } catch (JsonProcessingException exception) {
            return;
        }

        sessions.removeIf(session -> !send(session, textMessage));
        if (sessions.isEmpty()) {
            sessionsByChatRoomId.remove(message.chatRoomId(), sessions);
        }
    }

    private boolean send(WebSocketSession session, TextMessage message) {
        if (!session.isOpen()) {
            return false;
        }

        try {
            session.sendMessage(message);
            return true;
        } catch (IOException exception) {
            return false;
        }
    }

    @SuppressWarnings("unchecked")
    private Set<UUID> subscribedChatRoomIds(WebSocketSession session) {
        Object value = session.getAttributes().get(ChatWebSocketSessionAttributes.CHAT_ROOM_IDS);
        if (value instanceof Set<?> existingSet) {
            return (Set<UUID>) existingSet;
        }

        Set<UUID> chatRoomIds = ConcurrentHashMap.newKeySet();
        session.getAttributes().put(ChatWebSocketSessionAttributes.CHAT_ROOM_IDS, chatRoomIds);
        return chatRoomIds;
    }
}
