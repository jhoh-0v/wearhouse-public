package modules.marketplace.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.support.JwtTestTokenFactory;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.closet.service.ClothingAnalysisPipeline;
import modules.closet.service.ClothingAnalysisResult;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceItemEntity;
import modules.marketplace.entity.MarketplaceStatus;
import modules.marketplace.repository.MarketplaceItemRepository;
import modules.media.service.MediaStorageClient;
import modules.media.service.MediaStorageNamespace;
import modules.support.PostgresTestContainerSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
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
class MarketplaceControllerIntegrationTest {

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
    private MarketplaceItemRepository marketplaceItemRepository;

    @Autowired
    private JwtProperties jwtProperties;

    @MockBean
    private MediaStorageClient mediaStorageClient;

    @MockBean
    private ClothingAnalysisPipeline clothingAnalysisPipeline;

    @BeforeEach
    void cleanDatabase() {
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM chat_rooms");
        jdbcTemplate.execute("DELETE FROM marketplace_items");
        jdbcTemplate.execute("DELETE FROM comments");
        jdbcTemplate.execute("DELETE FROM post_likes");
        jdbcTemplate.execute("DELETE FROM posts");
        jdbcTemplate.execute("DELETE FROM media_assets");
        jdbcTemplate.execute("DELETE FROM outfits");
        jdbcTemplate.execute("DELETE FROM clothing_items");
        jdbcTemplate.execute("DELETE FROM users");

        given(mediaStorageClient.upload(any(MediaStorageNamespace.class), any(UUID.class), anyString(), any(byte[].class)))
            .willAnswer(invocation -> {
                MediaStorageNamespace namespace = invocation.getArgument(0);
                UUID mediaAssetId = invocation.getArgument(1);
                return new MediaStorageClient.StoredObject(
                    stableImageUrl(namespace, mediaAssetId),
                    signedUrl(mediaAssetId)
                );
            });
        given(mediaStorageClient.regenerateSignedUrl(anyString()))
            .willAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void createMarketplaceItemDerivesSellerAndInitialDraftStatus() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");

        mockMvc.perform(post("/marketplace/items")
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_id": "%s",
                      "title": "Black Cotton Jacket",
                      "description": "Lightly used jacket in excellent condition.",
                      "price": 49000,
                      "currency": "KRW",
                      "condition": "good"
                    }
                    """.formatted(clothingItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.seller_user_id").value(sellerId.toString()))
            .andExpect(jsonPath("$.data.clothing_item_id").value(clothingItemId.toString()))
            .andExpect(jsonPath("$.data.category").value("top"))
            .andExpect(jsonPath("$.data.status").value("draft"));
    }

    @Test
    void createMarketplaceItemRejectsInvalidClothingItem() throws Exception {
        UUID sellerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(sellerId);
        insertUser(otherUserId);
        UUID otherUsersItemId = insertClothingItem(otherUserId, "navy");

        mockMvc.perform(post("/marketplace/items")
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_id": "%s",
                      "title": "Black Cotton Jacket",
                      "description": "Lightly used jacket in excellent condition.",
                      "price": 49000,
                      "currency": "KRW",
                      "condition": "good"
                    }
                    """.formatted(otherUsersItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_INVALID_CLOTHING_ITEM"));
    }

    @Test
    void createMarketplaceItemFromUploadCreatesClosetItemAndDraftListing() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);

        given(clothingAnalysisPipeline.analyze(anyString(), any(), any(), any()))
            .willReturn(new ClothingAnalysisResult(
                ClothingCategory.OUTERWEAR,
                "black",
                "cotton",
                "solid",
                ClothingSeason.FALL,
                List.of("minimal"),
                "WearHouse"
            ));

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "jacket.jpg",
            "image/jpeg",
            jpegBytes()
        );

        mockMvc.perform(multipart("/marketplace/items/upload")
                .file(image)
                .param("title", "Black Cotton Jacket")
                .param("description", "Lightly used jacket.")
                .param("price", "49000")
                .param("currency", "KRW")
                .param("condition", "good")
                .param("category", "outerwear")
                .param("season", "fall")
                .header("Authorization", bearerToken(sellerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.seller_user_id").value(sellerId.toString()))
            .andExpect(jsonPath("$.data.status").value("draft"))
            .andExpect(jsonPath("$.data.category").value("outerwear"))
            .andExpect(jsonPath("$.data.image_url").isString());

        Integer clothingItemCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM clothing_items WHERE user_id = ?",
            Integer.class,
            sellerId
        );
        Integer listingCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM marketplace_items WHERE seller_user_id = ?",
            Integer.class,
            sellerId
        );
        String closetTitle = jdbcTemplate.queryForObject(
            "SELECT title FROM clothing_items WHERE user_id = ?",
            String.class,
            sellerId
        );
        assertThat(clothingItemCount).isEqualTo(1);
        assertThat(listingCount).isEqualTo(1);
        assertThat(closetTitle).isEqualTo("Black Cotton Jacket");
    }

    @Test
    void createMarketplaceItemRejectsNonCanonicalFields() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");

        mockMvc.perform(post("/marketplace/items")
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "seller_user_id": "%s",
                      "clothing_item_id": "%s",
                      "title": "Black Cotton Jacket",
                      "price": 49000,
                      "currency": "KRW",
                      "condition": "good",
                      "image_urls": ["https://example.com/image.jpg"]
                    }
                    """.formatted(sellerId, clothingItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void getMarketplaceItemsListsAndFiltersCanonicalListings() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID sellerOneId = UUID.randomUUID();
        UUID sellerTwoId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(sellerOneId);
        insertUser(sellerTwoId);

        UUID sellerOneItemId = insertClothingItem(sellerOneId, "black");
        UUID sellerTwoItemId = insertClothingItem(sellerTwoId, "white");

        MarketplaceItemEntity matchingListing = persistMarketplaceItem(
            sellerOneId,
            sellerOneItemId,
            "Matching",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.ACTIVE,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        persistMarketplaceItem(
            sellerOneId,
            sellerOneItemId,
            "Wrong Status",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.DRAFT,
            Instant.parse("2025-01-02T10:30:00Z")
        );
        persistMarketplaceItem(
            sellerTwoId,
            sellerTwoItemId,
            "Wrong Seller",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.ACTIVE,
            Instant.parse("2025-01-01T10:30:00Z")
        );

        MvcResult mvcResult = mockMvc.perform(get("/marketplace/items")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20")
                .queryParam("status", "active")
                .queryParam("seller_user_id", sellerOneId.toString())
                .queryParam("condition", "good"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(1))
            .andExpect(jsonPath("$.pagination.page_size").value(20))
            .andExpect(jsonPath("$.pagination.total_items").value(1))
            .andExpect(jsonPath("$.pagination.total_pages").value(1))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedIds = response.path("items").findValuesAsText("id");
        assertThat(returnedIds).containsExactly(matchingListing.getId().toString());
    }

    @Test
    void getMarketplaceItemReturnsSingleListing() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Black Cotton Jacket",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.ACTIVE,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(get("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(listing.getId().toString()))
            .andExpect(jsonPath("$.data.seller_user_id").value(sellerId.toString()))
            .andExpect(jsonPath("$.data.clothing_item_id").value(clothingItemId.toString()))
            .andExpect(jsonPath("$.data.category").value("top"));
    }

    @Test
    void sellerUpdatesMutableFieldsSuccessfully() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Original",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.DRAFT,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "title": "Updated Title",
                      "description": "Updated description.",
                      "price": 54000,
                      "condition": "fair",
                      "status": "active"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.title").value("Updated Title"))
            .andExpect(jsonPath("$.data.description").value("Updated description."))
            .andExpect(jsonPath("$.data.price").value(54000))
            .andExpect(jsonPath("$.data.condition").value("fair"))
            .andExpect(jsonPath("$.data.status").value("active"));
    }

    @Test
    void sellerPerformsAllowedStatusTransitionsSuccessfully() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID firstClothingItemId = insertClothingItem(sellerId, "black");
        UUID secondClothingItemId = insertClothingItem(sellerId, "white");
        UUID thirdClothingItemId = insertClothingItem(sellerId, "navy");

        MarketplaceItemEntity draftListing = persistMarketplaceItem(
            sellerId,
            firstClothingItemId,
            "Draft Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.DRAFT,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        MarketplaceItemEntity activeListing = persistMarketplaceItem(
            sellerId,
            secondClothingItemId,
            "Active Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.ACTIVE,
            Instant.parse("2025-01-02T10:30:00Z")
        );
        MarketplaceItemEntity reservedListing = persistMarketplaceItem(
            sellerId,
            thirdClothingItemId,
            "Reserved Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.RESERVED,
            Instant.parse("2025-01-01T10:30:00Z")
        );

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", draftListing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "status": "active"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.status").value("active"));

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", activeListing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "status": "removed"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.status").value("removed"));

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", reservedListing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "status": "removed"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.status").value("removed"));
    }

    @Test
    void rejectForbiddenStatusTransitions() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity draftListing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Draft Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.DRAFT,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", draftListing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "status": "sold"
                    }
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_INVALID_STATUS_TRANSITION"));

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", draftListing.getId())
                .header("Authorization", bearerToken(sellerId))
                .contentType("application/json")
                .content("""
                    {
                      "status": "reserved"
                    }
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_INVALID_STATUS_TRANSITION"));
    }

    @Test
    void rejectUpdatesByNonSeller() throws Exception {
        UUID sellerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(sellerId);
        insertUser(otherUserId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Original",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.DRAFT,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(patch("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(otherUserId))
                .contentType("application/json")
                .content("""
                    {
                      "title": "Hijacked"
                    }
                    """))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_ITEM_ACCESS_DENIED"));
    }

    @Test
    void logicalRemoveSetsStatusRemovedAndPreservesChatReferences() throws Exception {
        UUID sellerId = UUID.randomUUID();
        UUID buyerId = UUID.randomUUID();
        insertUser(sellerId);
        insertUser(buyerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Active Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.ACTIVE,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        UUID chatRoomId = insertChatRoom(listing.getId(), buyerId, sellerId);

        mockMvc.perform(delete("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(sellerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(listing.getId().toString()));

        MarketplaceItemEntity updated = marketplaceItemRepository.findById(listing.getId()).orElseThrow();
        assertThat(updated.getStatus()).isEqualTo(MarketplaceStatus.REMOVED);
        Integer chatReferenceCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM chat_rooms WHERE id = ? AND marketplace_item_id = ?",
            Integer.class,
            chatRoomId,
            listing.getId()
        );
        assertThat(chatReferenceCount).isEqualTo(1);
    }

    @Test
    void deleteOnRemovedListingIsIdempotent() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Removed Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.REMOVED,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(delete("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(sellerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(listing.getId().toString()));

        MarketplaceItemEntity unchanged = marketplaceItemRepository.findById(listing.getId()).orElseThrow();
        assertThat(unchanged.getStatus()).isEqualTo(MarketplaceStatus.REMOVED);
    }

    @Test
    void deleteOnSoldListingIsRejected() throws Exception {
        UUID sellerId = UUID.randomUUID();
        insertUser(sellerId);
        UUID clothingItemId = insertClothingItem(sellerId, "black");
        MarketplaceItemEntity listing = persistMarketplaceItem(
            sellerId,
            clothingItemId,
            "Sold Listing",
            MarketplaceCondition.GOOD,
            MarketplaceStatus.SOLD,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(delete("/marketplace/items/{marketplaceItemId}", listing.getId())
                .header("Authorization", bearerToken(sellerId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_INVALID_STATUS_TRANSITION"));

        MarketplaceItemEntity unchanged = marketplaceItemRepository.findById(listing.getId()).orElseThrow();
        assertThat(unchanged.getStatus()).isEqualTo(MarketplaceStatus.SOLD);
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

    private UUID insertClothingItem(UUID userId, String color) {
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
            color,
            "cotton",
            "solid",
            "all_season",
            "WearHouse",
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );

        return clothingItemId;
    }

    private MarketplaceItemEntity persistMarketplaceItem(
        UUID sellerUserId,
        UUID clothingItemId,
        String title,
        MarketplaceCondition condition,
        MarketplaceStatus status,
        Instant createdAt
    ) {
        MarketplaceItemEntity entity = new MarketplaceItemEntity();
        entity.setId(UUID.randomUUID());
        entity.setSellerUserId(sellerUserId);
        entity.setClothingItemId(clothingItemId);
        entity.setTitle(title);
        entity.setDescription("Marketplace item");
        entity.setPrice(new BigDecimal("49000"));
        entity.setCurrency("KRW");
        entity.setCondition(condition);
        entity.setStatus(status);
        entity.setCreatedAt(createdAt);
        entity.setUpdatedAt(createdAt);
        return marketplaceItemRepository.save(entity);
    }

    private UUID insertChatRoom(UUID marketplaceItemId, UUID buyerId, UUID sellerId) {
        UUID chatRoomId = UUID.randomUUID();
        jdbcTemplate.update(
            """
            INSERT INTO chat_rooms (
                id,
                marketplace_item_id,
                buyer_id,
                seller_id,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            chatRoomId,
            marketplaceItemId,
            buyerId,
            sellerId,
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );
        return chatRoomId;
    }

    private byte[] jpegBytes() throws Exception {
        BufferedImage image = new BufferedImage(12, 12, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setColor(Color.BLACK);
        graphics.fillRect(0, 0, 12, 12);
        graphics.dispose();

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "jpg", output);
        return output.toByteArray();
    }

    private String stableImageUrl(MediaStorageNamespace namespace, UUID mediaAssetId) {
        return "s3://wearhouse-storage/media/" + namespace.pathSegment() + "/2026/06/02/" + mediaAssetId + ".jpg";
    }

    private String signedUrl(UUID mediaAssetId) {
        return "https://media.warehouse.app/media/" + mediaAssetId + ".jpg?signature=test";
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }
}
