package modules.chat.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.JwtTokenService;
import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import modules.chat.service.ChatService;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
public class ChatWebSocketHandler extends TextWebSocketHandler {

    private final JwtTokenService jwtTokenService;
    private final ChatService chatService;
    private final ChatWebSocketSessionRegistry sessionRegistry;
    private final ObjectMapper objectMapper;

    public ChatWebSocketHandler(
        JwtTokenService jwtTokenService,
        ChatService chatService,
        ChatWebSocketSessionRegistry sessionRegistry,
        ObjectMapper objectMapper
    ) {
        this.jwtTokenService = jwtTokenService;
        this.chatService = chatService;
        this.sessionRegistry = sessionRegistry;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String accessToken = extractAccessToken(session.getUri());
        if (accessToken == null || accessToken.isBlank()) {
            session.close(CloseStatus.NOT_ACCEPTABLE.withReason("Missing access token."));
            return;
        }

        try {
            UUID authenticatedUserId = jwtTokenService.resolveAuthenticatedUserId(accessToken);
            session.getAttributes().put(ChatWebSocketSessionAttributes.AUTHENTICATED_USER_ID, authenticatedUserId);
        } catch (RuntimeException exception) {
            session.close(CloseStatus.NOT_ACCEPTABLE.withReason("Invalid access token."));
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        UUID authenticatedUserId = getAuthenticatedUserId(session);
        if (authenticatedUserId == null) {
            session.close(CloseStatus.NOT_ACCEPTABLE.withReason("Authentication required."));
            return;
        }

        JsonNode payload;
        try {
            payload = objectMapper.readTree(message.getPayload());
        } catch (IOException exception) {
            sendError(session, "INVALID_REQUEST", "Message must be valid JSON.");
            return;
        }

        String type = payload.path("type").asText("");
        if (!"subscribe".equals(type)) {
            sendError(session, "INVALID_REQUEST", "Only subscribe messages are supported.");
            return;
        }

        String chatRoomIdValue = payload.path("chat_room_id").asText("");
        UUID chatRoomId;
        try {
            chatRoomId = UUID.fromString(chatRoomIdValue);
        } catch (IllegalArgumentException exception) {
            sendError(session, "INVALID_REQUEST", "chat_room_id must be a UUID.");
            return;
        }

        try {
            chatService.validateChatRoomParticipant(authenticatedUserId, chatRoomId);
            sessionRegistry.subscribe(session, chatRoomId);
        } catch (ApiException exception) {
            sendError(session, exception.getErrorCode(), exception.getMessage());
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Chat room access denied."));
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) throws Exception {
        sessionRegistry.unsubscribe(session);
        if (session.isOpen()) {
            session.close(CloseStatus.SERVER_ERROR);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        sessionRegistry.unsubscribe(session);
    }

    private UUID getAuthenticatedUserId(WebSocketSession session) {
        Object userId = session.getAttributes().get(ChatWebSocketSessionAttributes.AUTHENTICATED_USER_ID);
        return userId instanceof UUID uuid ? uuid : null;
    }

    private String extractAccessToken(URI uri) {
        if (uri == null || uri.getRawQuery() == null) {
            return null;
        }

        String[] pairs = uri.getRawQuery().split("&");
        for (String pair : pairs) {
            int separatorIndex = pair.indexOf('=');
            String key = separatorIndex >= 0 ? pair.substring(0, separatorIndex) : pair;
            if (!"access_token".equals(URLDecoder.decode(key, StandardCharsets.UTF_8))) {
                continue;
            }

            String value = separatorIndex >= 0 ? pair.substring(separatorIndex + 1) : "";
            return URLDecoder.decode(value, StandardCharsets.UTF_8);
        }

        return null;
    }

    private void sendError(WebSocketSession session, String code, String message) throws IOException {
        if (!session.isOpen()) {
            return;
        }

        String payload = objectMapper.writeValueAsString(new ChatWebSocketErrorEvent(
            "chat_error",
            code,
            message
        ));
        session.sendMessage(new TextMessage(payload));
    }

    private record ChatWebSocketErrorEvent(
        String event,
        String code,
        String message
    ) {
    }
}
