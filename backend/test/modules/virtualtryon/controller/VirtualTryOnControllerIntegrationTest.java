package modules.virtualtryon.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.community.support.JwtTestTokenFactory;
import modules.media.repository.MediaAssetRepository;
import modules.media.service.MediaStorageClient;
import modules.media.service.MediaStorageNamespace;
import modules.support.PostgresTestContainerSupport;
import modules.virtualtryon.service.GeneratedPreviewResult;
import modules.virtualtryon.service.VirtualTryOnGenerationPipeline;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = WearHouseBackendApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class VirtualTryOnControllerIntegrationTest {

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
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private JwtProperties jwtProperties;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @MockBean
    private MediaStorageClient mediaStorageClient;

    @MockBean
    private VirtualTryOnGenerationPipeline virtualTryOnGenerationPipeline;

    @BeforeEach
    void cleanDatabase() {
        jdbcTemplate.execute("DELETE FROM recommendation_feedback");
        jdbcTemplate.execute("DELETE FROM recommendations");
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM chat_rooms");
        jdbcTemplate.execute("DELETE FROM marketplace_items");
        jdbcTemplate.execute("DELETE FROM comments");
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
                    "s3://wearhouse-storage/media/" + namespace.pathSegment() + "/2026/06/02/" + mediaAssetId + ".jpg",
                    signedUrl(mediaAssetId, "preview")
                );
            });
        given(mediaStorageClient.regenerateSignedUrl(anyString()))
            .willAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void createPreviewWithOwnedClothingItemsReturnsCanonicalMediaAsset() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");
        UUID outfitId = insertOutfit(userId, List.of(firstItemId, secondItemId));

        given(virtualTryOnGenerationPipeline.generate(any(), any(), any()))
            .willReturn(new GeneratedPreviewResult(
                jpegBytes(),
                "image/jpeg",
                List.of(firstItemId, secondItemId)
            ));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"],
                      "source_outfit_id": "%s"
                    }
                    """.formatted(firstItemId, secondItemId, outfitId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.owner_user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.media_type").value("image"))
            .andExpect(jsonPath("$.data.mime_type").value("image/jpeg"))
            .andExpect(jsonPath("$.data.status").value("active"))
            .andExpect(jsonPath("$.data.storage_url").value(org.hamcrest.Matchers.containsString("signature=preview")));

        assertThat(mediaAssetRepository.count()).isEqualTo(1);
    }

    @Test
    void createPreviewRejectsDuplicateClothingItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"]
                    }
                    """.formatted(firstItemId, firstItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void createPreviewAcceptsMoreThanFourUniqueClothingItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");
        UUID thirdItemId = insertClothingItem(userId, Instant.parse("2025-01-03T10:00:00Z"), "outerwear");
        UUID fourthItemId = insertClothingItem(userId, Instant.parse("2025-01-04T10:00:00Z"), "shoes");
        UUID fifthItemId = insertClothingItem(userId, Instant.parse("2025-01-05T10:00:00Z"), "bag");

        given(virtualTryOnGenerationPipeline.generate(any(), any(), any()))
            .willReturn(new GeneratedPreviewResult(
                jpegBytes(),
                "image/jpeg",
                List.of(firstItemId, secondItemId, thirdItemId, fourthItemId, fifthItemId)
            ));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s", "%s", "%s", "%s"]
                    }
                    """.formatted(firstItemId, secondItemId, thirdItemId, fourthItemId, fifthItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.media_type").value("image"))
            .andExpect(jsonPath("$.data.status").value("active"));

        assertThat(mediaAssetRepository.count()).isEqualTo(1);
    }

    @Test
    void createPreviewRejectsForeignClothingItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);
        UUID ownedItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID foreignItemId = insertClothingItem(otherUserId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"]
                    }
                    """.formatted(ownedItemId, foreignItemId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_ACCESS_DENIED"));
    }

    @Test
    void createPreviewWithActiveMarketplaceItemReturnsCanonicalMediaAssetForRequester() throws Exception {
        UUID buyerUserId = UUID.randomUUID();
        UUID sellerUserId = UUID.randomUUID();
        insertUser(buyerUserId);
        insertUser(sellerUserId);
        UUID sellerClothingItemId = insertClothingItem(sellerUserId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID marketplaceItemId = insertMarketplaceItem(
            sellerUserId,
            sellerClothingItemId,
            "active",
            Instant.parse("2025-01-02T10:00:00Z")
        );

        given(virtualTryOnGenerationPipeline.generate(any(), any(), any()))
            .willReturn(new GeneratedPreviewResult(
                jpegBytes(),
                "image/jpeg",
                List.of(sellerClothingItemId)
            ));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(buyerUserId))
                .contentType("application/json")
                .content("""
                    {
                      "marketplace_item_id": "%s"
                    }
                    """.formatted(marketplaceItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.owner_user_id").value(buyerUserId.toString()))
            .andExpect(jsonPath("$.data.media_type").value("image"))
            .andExpect(jsonPath("$.data.status").value("active"));

        assertThat(mediaAssetRepository.count()).isEqualTo(1);
    }

    @Test
    void createPreviewRejectsInactiveMarketplaceItem() throws Exception {
        UUID buyerUserId = UUID.randomUUID();
        UUID sellerUserId = UUID.randomUUID();
        insertUser(buyerUserId);
        insertUser(sellerUserId);
        UUID sellerClothingItemId = insertClothingItem(sellerUserId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID marketplaceItemId = insertMarketplaceItem(
            sellerUserId,
            sellerClothingItemId,
            "draft",
            Instant.parse("2025-01-02T10:00:00Z")
        );

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(buyerUserId))
                .contentType("application/json")
                .content("""
                    {
                      "marketplace_item_id": "%s"
                    }
                    """.formatted(marketplaceItemId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_ITEM_NOT_ACTIVE"));

        assertThat(mediaAssetRepository.count()).isZero();
    }

    @Test
    void createPreviewRejectsForeignSourceOutfitId() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");
        UUID foreignOutfitItemId = insertClothingItem(otherUserId, Instant.parse("2025-01-03T10:00:00Z"));
        UUID foreignOutfitId = insertOutfit(otherUserId, List.of(foreignOutfitItemId));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"],
                      "source_outfit_id": "%s"
                    }
                    """.formatted(firstItemId, secondItemId, foreignOutfitId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("OUTFIT_ACCESS_DENIED"));
    }

    @Test
    void createPreviewDoesNotPersistMediaAssetOnGenerationFailure() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");

        given(virtualTryOnGenerationPipeline.generate(any(), any(), any()))
            .willReturn(new GeneratedPreviewResult(
                jpegBytes(),
                "image/jpeg",
                List.of(firstItemId)
            ));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"]
                    }
                    """.formatted(firstItemId, secondItemId)))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.error.code").value("MEDIA_PROCESSING_FAILED"));

        assertThat(mediaAssetRepository.count()).isZero();
    }

    @Test
    void createPreviewRejectsDuplicateMarketplaceAndDirectTryOnSlot() throws Exception {
        UUID buyerUserId = UUID.randomUUID();
        UUID sellerUserId = UUID.randomUUID();
        insertUser(buyerUserId);
        insertUser(sellerUserId);
        UUID buyerTopItemId = insertClothingItem(buyerUserId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID sellerTopItemId = insertClothingItem(sellerUserId, Instant.parse("2025-01-02T10:00:00Z"), "top");
        UUID marketplaceItemId = insertMarketplaceItem(
            sellerUserId,
            sellerTopItemId,
            "active",
            Instant.parse("2025-01-03T10:00:00Z")
        );

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(buyerUserId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s"],
                      "marketplace_item_id": "%s"
                    }
                    """.formatted(buyerTopItemId, marketplaceItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        assertThat(mediaAssetRepository.count()).isZero();
    }

    @Test
    void createPreviewRejectsDuplicateRenderedClothingItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"), "top");
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"), "bottom");

        given(virtualTryOnGenerationPipeline.generate(any(), any(), any()))
            .willReturn(new GeneratedPreviewResult(
                jpegBytes(),
                "image/jpeg",
                List.of(firstItemId, firstItemId, secondItemId)
            ));

        mockMvc.perform(post("/virtual-tryon/previews")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s", "%s"]
                    }
                    """.formatted(firstItemId, secondItemId)))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.error.code").value("MEDIA_PROCESSING_FAILED"));

        assertThat(mediaAssetRepository.count()).isZero();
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

    private UUID insertClothingItem(UUID userId, Instant createdAt) {
        return insertClothingItem(userId, createdAt, "top");
    }

    private UUID insertClothingItem(UUID userId, Instant createdAt, String category) {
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
            "https://example.com/" + clothingItemId + ".jpg",
            category,
            "black",
            "cotton",
            "solid",
            "all_season",
            "WearHouse",
            java.sql.Timestamp.from(createdAt),
            java.sql.Timestamp.from(createdAt)
        );
        return clothingItemId;
    }

    private UUID insertOutfit(UUID userId, List<UUID> clothingItemIds) throws SQLException {
        UUID outfitId = UUID.randomUUID();
        jdbcTemplate.update(connection -> {
            var statement = connection.prepareStatement(
                """
                INSERT INTO outfits (
                    id,
                    user_id,
                    name,
                    description,
                    clothing_item_ids,
                    created_at,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """
            );
            statement.setObject(1, outfitId);
            statement.setObject(2, userId);
            statement.setString(3, "Source Outfit");
            statement.setString(4, "Preview seed");
            statement.setArray(5, uuidArray(connection, clothingItemIds));
            statement.setTimestamp(6, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            statement.setTimestamp(7, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            return statement;
        });
        return outfitId;
    }

    private UUID insertMarketplaceItem(
        UUID sellerUserId,
        UUID clothingItemId,
        String status,
        Instant createdAt
    ) {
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
            sellerUserId,
            clothingItemId,
            "Marketplace Listing",
            "Preview listing",
            new java.math.BigDecimal("12000.00"),
            "KRW",
            "good",
            status,
            java.sql.Timestamp.from(createdAt),
            java.sql.Timestamp.from(createdAt)
        );
        return marketplaceItemId;
    }

    private Array uuidArray(Connection connection, List<UUID> values) throws SQLException {
        return connection.createArrayOf("uuid", values.toArray(UUID[]::new));
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }

    private byte[] jpegBytes() throws Exception {
        BufferedImage image = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.BLACK.getRGB());
        image.setRGB(3, 3, Color.WHITE.getRGB());

        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", outputStream);
        return outputStream.toByteArray();
    }

    private String signedUrl(UUID mediaAssetId, String suffix) {
        return "https://media.warehouse.app/media/" + mediaAssetId
            + ".jpg?signature=" + suffix
            + "&expires_at=2025-01-15T10:40:00Z";
    }
}
