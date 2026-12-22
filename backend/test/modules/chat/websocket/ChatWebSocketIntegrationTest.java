package modules.chat.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import modules.chat.entity.ChatRoomEntity;
import modules.chat.repository.ChatRoomRepository;
import modules.community.support.JwtTestTokenFactory;
import modules.support.PostgresTestContainerSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(
    classes = WearHouseBackendApplication.class,
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ChatWebSocketIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("wearhouse_test")
        .withUsername("wearhouse")
        .withPassword("wearhouse");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        PostgresTestContainerSupport.registerProperties(registry, postgres);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private ChatRoomRepository chatRoomRepository;

    @Autowired
    private JwtProperties jwtProperties;

    @LocalServerPort
    private int port;

    private final StandardWebSocketClient webSocketClient = new StandardWebSocketClient();
    private WebSocketSession buyerSession;
    private WebSocketSession sellerSession;

    @BeforeEach
    void cleanDatabase() {
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM chat_rooms");
        jdbcTemplate.execute("DELETE FROM marketplace_items");
        jdbcTemplate.execute("DELETE FROM comments");
        jdbcTemplate.execute("DELETE FROM posts");
        jdbcTemplate.execute("DELETE FROM media_assets");
        jdbcTemplate.execute("DELETE FROM outfits");
        jdbcTemplate.execute("DELETE FROM clothing_items");
        jdbcTemplate.execute("DELETE FROM users");
    }

    @AfterEach
    void closeWebSockets() throws Exception {
        closeSession(buyerSession);
        closeSession(sellerSession);
    }

    @Test
    void subscribedParticipantsReceiveRealtimeMessageCreatedEvents() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId);
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        QueueingWebSocketHandler buyerHandler = new QueueingWebSocketHandler();
        QueueingWebSocketHandler sellerHandler = new QueueingWebSocketHandler();
        buyerSession = connectWebSocket(buyerId, buyerHandler);
        sellerSession = connectWebSocket(sellerId, sellerHandler);

        buyerSession.sendMessage(subscribeMessage(chatRoom.getId()));
        sellerSession.sendMessage(subscribeMessage(chatRoom.getId()));

        mockMvc.perform(post("/chat/messages")
                .header("Authorization", bearerToken(buyerId))
                .contentType("application/json")
                .content("""
                    {
                      "chat_room_id": "%s",
                      "content": "Is this still available?"
                    }
                    """.formatted(chatRoom.getId())))
            .andExpect(status().isOk());

        assertRealtimeMessageCreatedEvent(
            buyerHandler.takeTextMessage(),
            chatRoom.getId(),
            buyerId,
            "Is this still available?"
        );
        assertRealtimeMessageCreatedEvent(
            sellerHandler.takeTextMessage(),
            chatRoom.getId(),
            buyerId,
            "Is this still available?"
        );
    }

    @Test
    void nonParticipantSubscriptionIsRejected() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        insertUser(outsiderId);
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId);
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        QueueingWebSocketHandler outsiderHandler = new QueueingWebSocketHandler();
        buyerSession = connectWebSocket(outsiderId, outsiderHandler);

        buyerSession.sendMessage(subscribeMessage(chatRoom.getId()));

        JsonNode errorEvent = objectMapper.readTree(outsiderHandler.takeTextMessage());
        assertThat(errorEvent.path("event").asText()).isEqualTo("chat_error");
        assertThat(errorEvent.path("code").asText()).isEqualTo("CHAT_ROOM_ACCESS_DENIED");
        assertThat(outsiderHandler.takeCloseStatus().getCode()).isEqualTo(CloseStatus.POLICY_VIOLATION.getCode());
    }

    private WebSocketSession connectWebSocket(UUID userId, QueueingWebSocketHandler handler) throws Exception {
        URI uri = URI.create("ws://localhost:%d/api/ws/chat?access_token=%s".formatted(
            port,
            bearerTokenValue(userId)
        ));
        return webSocketClient.execute(handler, uri.toString()).get(5, TimeUnit.SECONDS);
    }

    private TextMessage subscribeMessage(UUID chatRoomId) {
        return new TextMessage("""
            {
              "type": "subscribe",
              "chat_room_id": "%s"
            }
            """.formatted(chatRoomId));
    }

    private void assertRealtimeMessageCreatedEvent(
        String payload,
        UUID chatRoomId,
        UUID senderId,
        String content
    ) throws Exception {
        JsonNode event = objectMapper.readTree(payload);
        assertThat(event.path("event").asText()).isEqualTo("chat_message_created");
        assertThat(event.path("data").path("chat_room_id").asText()).isEqualTo(chatRoomId.toString());
        assertThat(event.path("data").path("sender_id").asText()).isEqualTo(senderId.toString());
        assertThat(event.path("data").path("content").asText()).isEqualTo(content);
        assertThat(event.path("data").path("id").asText()).isNotBlank();
        assertThat(event.path("data").path("created_at").asText()).isNotBlank();
    }

    private UUID insertMarketplaceListingForSeller(UUID sellerId) {
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId);
        UUID marketplaceItemId = UUID.randomUUID();

        jdbcTemplate.update(
            """
            INSERT INTO marketplace_items (
                id,
                seller_user_id,
                clothing_item_id,
                title,
                description,
                price,
                currency,
                condition,
                status,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            marketplaceItemId,
            sellerId,
            clothingItemId,
            "Listing " + marketplaceItemId.toString().substring(0, 8),
            "Marketplace item",
            new BigDecimal("49000"),
            "KRW",
            "good",
            "active",
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );

        return marketplaceItemId;
    }

    private UUID insertClothingItem(UUID userId) {
        UUID clothingItemId = UUID.randomUUID();

        jdbcTemplate.update(
            """
            INSERT INTO clothing_items (
                id,
                user_id,
                image_url,
                category,
                color,
                material,
                pattern,
                season,
                style_tags,
                brand,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ARRAY['casual']::text[], ?, ?, ?)
            """,
            clothingItemId,
            userId,
            "https://example.com/item.jpg",
            "top",
            "black",
            "cotton",
            "solid",
            "all_season",
            "WearHouse",
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );

        return clothingItemId;
    }

    private void insertUser(UUID userId) {
        jdbcTemplate.update(
            """
            INSERT INTO users (
                id,
                email,
                username,
                password_hash,
                display_name,
                profile_image_url,
                gender,
                age_group,
                height_cm,
                weight_kg,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO NOTHING
            """,
            userId,
            userId + "@example.com",
            "user_" + new BigInteger(userId.toString().replace("-", ""), 16).toString(36).substring(0, 12),
            JwtTestTokenFactory.createPasswordHash("Password123"),
            "Display " + userId.toString().substring(0, 8),
            null,
            "prefer_not_to_say",
            "twenties",
            null,
            null,
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );
    }

    private ChatRoomEntity persistChatRoom(
        UUID marketplaceItemId,
        UUID buyerId,
        UUID sellerId,
        Instant createdAt
    ) {
        insertUser(buyerId);
        insertUser(sellerId);

        ChatRoomEntity chatRoomEntity = new ChatRoomEntity();
        chatRoomEntity.setId(UUID.randomUUID());
        chatRoomEntity.setMarketplaceItemId(marketplaceItemId);
        chatRoomEntity.setBuyerId(buyerId);
        chatRoomEntity.setSellerId(sellerId);
        chatRoomEntity.setCreatedAt(createdAt);
        chatRoomEntity.setUpdatedAt(createdAt);
        return chatRoomRepository.save(chatRoomEntity);
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + bearerTokenValue(userId);
    }

    private String bearerTokenValue(UUID userId) {
        return JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }

    private void closeSession(WebSocketSession session) throws Exception {
        if (session != null && session.isOpen()) {
            session.close();
        }
    }

    private final class QueueingWebSocketHandler extends TextWebSocketHandler {
        private final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
        private final BlockingQueue<CloseStatus> closeStatuses = new LinkedBlockingQueue<>();

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) {
            messages.add(message.getPayload());
        }

        @Override
        public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
            closeStatuses.add(status);
        }

        private String takeTextMessage() throws InterruptedException {
            String message = messages.poll(5, TimeUnit.SECONDS);
            assertThat(message).isNotNull();
            return message;
        }

        private CloseStatus takeCloseStatus() throws InterruptedException {
            CloseStatus status = closeStatuses.poll(5, TimeUnit.SECONDS);
            assertThat(status).isNotNull();
            return status;
        }
    }
}
