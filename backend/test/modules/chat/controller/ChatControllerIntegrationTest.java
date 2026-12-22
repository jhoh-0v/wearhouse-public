package modules.chat.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.chat.entity.ChatRoomEntity;
import modules.chat.entity.MessageEntity;
import modules.chat.repository.ChatRoomRepository;
import modules.chat.repository.MessageRepository;
import modules.community.support.JwtTestTokenFactory;
import modules.support.PostgresTestContainerSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = WearHouseBackendApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ChatControllerIntegrationTest {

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
    private MessageRepository messageRepository;

    @Autowired
    private JwtProperties jwtProperties;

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

    @Test
    void createChatRoomCreatesBuyerSellerRoom() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        insertUser(buyerId);

        mockMvc.perform(post("/chat/rooms")
                .header("Authorization", bearerToken(buyerId))
                .contentType("application/json")
                .content("""
                    {
                      "marketplace_item_id": "%s"
                    }
                    """.formatted(marketplaceItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.marketplace_item_id").value(marketplaceItemId.toString()))
            .andExpect(jsonPath("$.data.buyer_id").value(buyerId.toString()))
            .andExpect(jsonPath("$.data.seller_id").value(sellerId.toString()));
    }

    @Test
    void listRoomsReturnsOnlyRoomsForAuthenticatedUser() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sellerOneId = UUID.randomUUID();
        UUID buyerTwoId = UUID.randomUUID();
        UUID unrelatedBuyerId = UUID.randomUUID();
        UUID unrelatedSellerId = UUID.randomUUID();

        insertUser(userId);

        UUID marketplaceItemOneId = insertMarketplaceListingForSeller(sellerOneId, "active");
        UUID marketplaceItemTwoId = insertMarketplaceListingForSeller(userId, "active");
        UUID unrelatedMarketplaceItemId = insertMarketplaceListingForSeller(unrelatedSellerId, "active");

        ChatRoomEntity recentlyUpdatedRoom = persistChatRoom(
            marketplaceItemTwoId,
            buyerTwoId,
            userId,
            Instant.parse("2025-01-04T10:30:00Z"),
            Instant.parse("2025-01-06T10:30:00Z")
        );
        ChatRoomEntity olderActivityRoom = persistChatRoom(
            marketplaceItemOneId,
            userId,
            sellerOneId,
            Instant.parse("2025-01-05T10:30:00Z"),
            Instant.parse("2025-01-05T10:30:00Z")
        );
        persistChatRoom(
            unrelatedMarketplaceItemId,
            unrelatedBuyerId,
            unrelatedSellerId,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        MvcResult mvcResult = mockMvc.perform(get("/chat/rooms")
                .header("Authorization", bearerToken(userId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(1))
            .andExpect(jsonPath("$.pagination.page_size").value(20))
            .andExpect(jsonPath("$.pagination.total_items").value(2))
            .andExpect(jsonPath("$.pagination.total_pages").value(1))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedRoomIds = response.path("items").findValuesAsText("id");
        assertThat(returnedRoomIds).containsExactly(
            recentlyUpdatedRoom.getId().toString(),
            olderActivityRoom.getId().toString()
        );
    }

    @Test
    void getChatRoomReturnsRoomForParticipant() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        mockMvc.perform(get("/chat/rooms/{chatRoomId}", chatRoom.getId())
                .header("Authorization", bearerToken(buyerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(chatRoom.getId().toString()))
            .andExpect(jsonPath("$.data.marketplace_item_id").value(marketplaceItemId.toString()));
    }

    @Test
    void sendMessageCreatesMessageForParticipant() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        Instant previousUpdatedAt = chatRoom.getUpdatedAt();

        MvcResult mvcResult = mockMvc.perform(post("/chat/messages")
                .header("Authorization", bearerToken(buyerId))
                .contentType("application/json")
                .content("""
                    {
                      "chat_room_id": "%s",
                      "content": "Is this still available?"
                    }
                    """.formatted(chatRoom.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.chat_room_id").value(chatRoom.getId().toString()))
            .andExpect(jsonPath("$.data.sender_id").value(buyerId.toString()))
            .andExpect(jsonPath("$.data.content").value("Is this still available?"))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        Instant messageCreatedAt = Instant.parse(response.path("data").path("created_at").asText());
        ChatRoomEntity updatedRoom = chatRoomRepository.findById(chatRoom.getId()).orElseThrow();
        assertThat(updatedRoom.getUpdatedAt()).isBetween(
            messageCreatedAt.minusMillis(1),
            messageCreatedAt.plusMillis(1)
        );
        assertThat(updatedRoom.getUpdatedAt()).isAfter(previousUpdatedAt);
    }

    @Test
    void listMessagesReturnsChronologicalMessagesForParticipant() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        persistMessage(chatRoom.getId(), buyerId, "first", Instant.parse("2025-01-05T10:31:00Z"));
        persistMessage(chatRoom.getId(), sellerId, "second", Instant.parse("2025-01-05T10:32:00Z"));

        MvcResult mvcResult = mockMvc.perform(get("/chat/rooms/{chatRoomId}/messages", chatRoom.getId())
                .header("Authorization", bearerToken(sellerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(1))
            .andExpect(jsonPath("$.pagination.page_size").value(20))
            .andExpect(jsonPath("$.pagination.total_items").value(2))
            .andExpect(jsonPath("$.pagination.total_pages").value(1))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedContents = response.path("items").findValuesAsText("content");
        assertThat(returnedContents).containsExactly("first", "second");
    }

    @Test
    void chatEndpointsRejectNonParticipants() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        insertUser(outsiderId);
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        mockMvc.perform(get("/chat/rooms/{chatRoomId}", chatRoom.getId())
                .header("Authorization", bearerToken(outsiderId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CHAT_ROOM_ACCESS_DENIED"));

        mockMvc.perform(post("/chat/messages")
                .header("Authorization", bearerToken(outsiderId))
                .contentType("application/json")
                .content("""
                    {
                      "chat_room_id": "%s",
                      "content": "Unauthorized"
                    }
                    """.formatted(chatRoom.getId())))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CHAT_ROOM_ACCESS_DENIED"));
    }

    @Test
    void chatEndpointsRejectNonCanonicalFields() throws Exception {
        UUID buyerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        UUID marketplaceItemId = insertMarketplaceListingForSeller(sellerId, "active");
        ChatRoomEntity chatRoom = persistChatRoom(
            marketplaceItemId,
            buyerId,
            sellerId,
            Instant.parse("2025-01-05T10:30:00Z")
        );

        mockMvc.perform(post("/chat/rooms")
                .header("Authorization", bearerToken(buyerId))
                .contentType("application/json")
                .content("""
                    {
                      "marketplace_item_id": "%s",
                      "buyer_id": "%s"
                    }
                    """.formatted(marketplaceItemId, buyerId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(post("/chat/messages")
                .header("Authorization", bearerToken(buyerId))
                .contentType("application/json")
                .content("""
                    {
                      "chat_room_id": "%s",
                      "content": "Hello",
                      "sender_id": "%s"
                    }
                    """.formatted(chatRoom.getId(), sellerId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    private UUID insertMarketplaceListingForSeller(UUID sellerId, String status) {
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
            status,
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
        return persistChatRoom(marketplaceItemId, buyerId, sellerId, createdAt, createdAt);
    }

    private ChatRoomEntity persistChatRoom(
        UUID marketplaceItemId,
        UUID buyerId,
        UUID sellerId,
        Instant createdAt,
        Instant updatedAt
    ) {
        insertUser(buyerId);
        insertUser(sellerId);

        ChatRoomEntity chatRoomEntity = new ChatRoomEntity();
        chatRoomEntity.setId(UUID.randomUUID());
        chatRoomEntity.setMarketplaceItemId(marketplaceItemId);
        chatRoomEntity.setBuyerId(buyerId);
        chatRoomEntity.setSellerId(sellerId);
        chatRoomEntity.setCreatedAt(createdAt);
        chatRoomEntity.setUpdatedAt(updatedAt);
        return chatRoomRepository.save(chatRoomEntity);
    }

    private MessageEntity persistMessage(UUID chatRoomId, UUID senderId, String content, Instant createdAt) {
        MessageEntity messageEntity = new MessageEntity();
        messageEntity.setId(UUID.randomUUID());
        messageEntity.setChatRoomId(chatRoomId);
        messageEntity.setSenderId(senderId);
        messageEntity.setContent(content);
        messageEntity.setCreatedAt(createdAt);
        return messageRepository.save(messageEntity);
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }
}
