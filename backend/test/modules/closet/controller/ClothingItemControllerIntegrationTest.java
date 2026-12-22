package modules.closet.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingItemEntity;
import modules.closet.entity.ClothingSeason;
import modules.closet.repository.ClothingItemRepository;
import modules.closet.service.ClothingAnalysisPipeline;
import modules.closet.service.ClothingAnalysisResult;
import modules.community.support.JwtTestTokenFactory;
import modules.media.entity.MediaAssetEntity;
import modules.media.repository.MediaAssetRepository;
import modules.media.service.MediaStorageClient;
import modules.media.service.MediaStorageNamespace;
import modules.reference.service.ReferenceValidationService;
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
class ClothingItemControllerIntegrationTest {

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
    private ClothingItemRepository clothingItemRepository;

    @Autowired
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private JwtProperties jwtProperties;

    @Autowired
    private ReferenceValidationService referenceValidationService;

    @MockBean
    private MediaStorageClient mediaStorageClient;

    @MockBean
    private ClothingAnalysisPipeline clothingAnalysisPipeline;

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
                    stableImageUrl(namespace, mediaAssetId),
                    signedUrl(mediaAssetId, "upload")
                );
            });
        given(mediaStorageClient.regenerateSignedUrl(anyString()))
            .willAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void createClothingItemWithCanonicalPayloadDerivesUserId() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(post("/closet/items")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "title": "Black Cotton Jacket",
                      "image_url": "https://example.com/black-jacket.jpg",
                      "category": "outerwear",
                      "color": "black",
                      "material": "cotton",
                      "pattern": "solid",
                      "season": "fall",
                      "style_tags": ["casual", "minimal"],
                      "brand": "WearHouse"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.title").value("Black Cotton Jacket"))
            .andExpect(jsonPath("$.data.image_url").value("https://example.com/black-jacket.jpg"))
            .andExpect(jsonPath("$.data.category").value("outerwear"))
            .andExpect(jsonPath("$.data.season").value("fall"))
            .andExpect(jsonPath("$.data.style_tags[0]").value("casual"));
    }

    @Test
    void uploadClothingItemPersistsCanonicalItemAfterAiAnalysis() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        given(clothingAnalysisPipeline.analyze(anyString(), any(), any(), any()))
            .willReturn(new ClothingAnalysisResult(
                ClothingCategory.OUTERWEAR,
                "black",
                "cotton",
                "solid",
                ClothingSeason.FALL,
                List.of("casual", "minimal"),
                "WearHouse"
            ));

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "coat.jpg",
            "image/jpeg",
            jpegBytes()
        );

        MvcResult mvcResult = mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .param("title", "Uploaded Coat")
                .param("category", "outerwear")
                .param("season", "fall")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.title").value("Uploaded Coat"))
            .andExpect(jsonPath("$.data.image_url").isString())
            .andExpect(jsonPath("$.data.category").value("outerwear"))
            .andExpect(jsonPath("$.data.color").value("black"))
            .andExpect(jsonPath("$.data.season").value("fall"))
            .andExpect(jsonPath("$.data.style_tags[0]").value("casual"))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        UUID clothingItemId = UUID.fromString(response.path("data").path("id").asText());
        ClothingItemEntity savedItem = clothingItemRepository.findById(clothingItemId).orElseThrow();
        assertThat(savedItem.getUserId()).isEqualTo(userId);
        assertThat(savedItem.getTitle()).isEqualTo("Uploaded Coat");
        assertThat(savedItem.getImageUrl()).startsWith("s3://wearhouse-storage/media/closet/");
        assertThat(mediaAssetRepository.findAll()).hasSize(1);
    }

    @Test
    void uploadClothingItemRejectsUnsupportedMimeType() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "notes.txt",
            "text/plain",
            "not-an-image".getBytes()
        );

        mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MEDIA_INVALID_TYPE"));
    }

    @Test
    void uploadClothingItemRejectsOversizedFile() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "large.png",
            "image/png",
            new byte[(10 * 1024 * 1024) + 1]
        );

        mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void uploadClothingItemRejectsMissingRequiredMetadataAfterUploadAndKeepsMediaAsset() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        given(clothingAnalysisPipeline.analyze(anyString(), any(), any(), any()))
            .willReturn(new ClothingAnalysisResult(
                null,
                "black",
                null,
                null,
                null,
                null,
                null
            ));

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "unknown.jpg",
            "image/jpeg",
            jpegBytes()
        );

        mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_INVALID_METADATA"));

        assertThat(mediaAssetRepository.findAll()).hasSize(1);
        assertThat(clothingItemRepository.findAll()).isEmpty();
    }

    @Test
    void uploadClothingItemRejectsColorOutsideControlledPalette() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        given(clothingAnalysisPipeline.analyze(anyString(), any(), any(), any()))
            .willReturn(new ClothingAnalysisResult(
                ClothingCategory.TOP,
                "teal",
                null,
                null,
                null,
                null,
                null
            ));

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "shirt.jpg",
            "image/jpeg",
            jpegBytes()
        );

        mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_INVALID_METADATA"));

        assertThat(mediaAssetRepository.findAll()).hasSize(1);
        assertThat(clothingItemRepository.findAll()).isEmpty();
    }

    @Test
    void uploadClothingItemAppliesSeasonAndStyleTagFallbacks() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        given(clothingAnalysisPipeline.analyze(anyString(), any(), any(), any()))
            .willReturn(new ClothingAnalysisResult(
                ClothingCategory.TOP,
                "blue",
                null,
                null,
                null,
                null,
                null
            ));

        MockMultipartFile image = new MockMultipartFile(
            "image",
            "shirt.webp",
            "image/webp",
            jpegBytes()
        );

        mockMvc.perform(multipart("/closet/items/upload")
                .file(image)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.category").value("top"))
            .andExpect(jsonPath("$.data.season").value("all_season"))
            .andExpect(jsonPath("$.data.style_tags").isArray())
            .andExpect(jsonPath("$.data.style_tags").isEmpty());
    }

    @Test
    void listClothingItemsReturnsOnlyAuthenticatedUsersItems() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);

        ClothingItemEntity newestOwnedItem = persistClothingItem(
            userId,
            "https://example.com/newest.jpg",
            ClothingCategory.OUTERWEAR,
            ClothingSeason.FALL,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        ClothingItemEntity olderOwnedItem = persistClothingItem(
            userId,
            "https://example.com/older.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-02T10:30:00Z")
        );
        persistClothingItem(
            otherUserId,
            "https://example.com/hidden.jpg",
            ClothingCategory.BOTTOM,
            ClothingSeason.WINTER,
            Instant.parse("2025-01-01T10:30:00Z")
        );

        MvcResult mvcResult = mockMvc.perform(get("/closet/items")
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
        List<String> returnedIds = response.path("items").findValuesAsText("id");
        assertThat(returnedIds).containsExactly(newestOwnedItem.getId().toString(), olderOwnedItem.getId().toString());
    }

    @Test
    void getClothingItemReturnsOwnedItemById() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/item.jpg",
            ClothingCategory.TOP,
            ClothingSeason.ALL_SEASON,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(get("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()))
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()));
    }

    @Test
    void updateClothingItemUpdatesAllowedFieldsOnly() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/original.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SUMMER,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(patch("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "title": "Updated Jacket",
                      "category": "outerwear",
                      "color": "navy",
                      "material": "denim",
                      "pattern": "solid",
                      "season": "fall",
                      "style_tags": ["minimal"],
                      "brand": "Updated Brand"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()))
            .andExpect(jsonPath("$.data.title").value("Updated Jacket"))
            .andExpect(jsonPath("$.data.image_url").value("https://example.com/original.jpg"))
            .andExpect(jsonPath("$.data.category").value("outerwear"))
            .andExpect(jsonPath("$.data.color").value("navy"))
            .andExpect(jsonPath("$.data.material").value("denim"))
            .andExpect(jsonPath("$.data.pattern").value("solid"))
            .andExpect(jsonPath("$.data.season").value("fall"))
            .andExpect(jsonPath("$.data.style_tags[0]").value("minimal"))
            .andExpect(jsonPath("$.data.brand").value("Updated Brand"));
    }

    @Test
    void clothingItemEndpointsRejectAccessToAnotherUsersItem() throws Exception {
        UUID ownerUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerUserId);
        insertUser(otherUserId);
        ClothingItemEntity clothingItem = persistClothingItem(
            ownerUserId,
            "https://example.com/private.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(get("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(otherUserId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_ACCESS_DENIED"));

        mockMvc.perform(patch("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(otherUserId))
                .contentType("application/json")
                .content("""
                    {
                      "color": "green"
                    }
                    """))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_ACCESS_DENIED"));
    }

    @Test
    void clothingItemEndpointsRejectNonCanonicalFields() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/private.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(post("/closet/items")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "user_id": "%s",
                      "image_url": "https://example.com/item.jpg",
                      "category": "top",
                      "color": "black",
                      "season": "all_season",
                      "style_tags": ["casual"]
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "image_url": "https://example.com/updated.jpg"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void listClothingItemsAppliesPaginationBehavior() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        persistClothingItem(
            userId,
            "https://example.com/first.jpg",
            ClothingCategory.OUTERWEAR,
            ClothingSeason.WINTER,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        ClothingItemEntity secondPageItem = persistClothingItem(
            userId,
            "https://example.com/second.jpg",
            ClothingCategory.TOP,
            ClothingSeason.FALL,
            Instant.parse("2025-01-02T10:30:00Z")
        );
        persistClothingItem(
            userId,
            "https://example.com/third.jpg",
            ClothingCategory.BOTTOM,
            ClothingSeason.SUMMER,
            Instant.parse("2025-01-01T10:30:00Z")
        );

        MvcResult mvcResult = mockMvc.perform(get("/closet/items")
                .header("Authorization", bearerToken(userId))
                .queryParam("page", "2")
                .queryParam("page_size", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(2))
            .andExpect(jsonPath("$.pagination.page_size").value(1))
            .andExpect(jsonPath("$.pagination.total_items").value(3))
            .andExpect(jsonPath("$.pagination.total_pages").value(3))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        assertThat(response.path("items")).hasSize(1);
        assertThat(response.path("items").get(0).path("id").asText()).isEqualTo(secondPageItem.getId().toString());
    }

    @Test
    void deleteClothingItemDeletesOwnedUnreferencedItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/deletable.jpg",
            ClothingCategory.TOP,
            ClothingSeason.ALL_SEASON,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()));

        assertThat(clothingItemRepository.findById(clothingItem.getId())).isEmpty();
    }

    @Test
    void deleteClothingItemRejectsAnotherUsersItem() throws Exception {
        UUID ownerUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerUserId);
        insertUser(otherUserId);
        ClothingItemEntity clothingItem = persistClothingItem(
            ownerUserId,
            "https://example.com/private-delete.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(otherUserId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_ACCESS_DENIED"));

        assertThat(clothingItemRepository.findById(clothingItem.getId())).isPresent();
    }

    @Test
    void deleteClothingItemRejectsItemReferencedByOutfit() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/outfit-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertOutfit(userId, List.of(clothingItem.getId()));

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_IN_USE"));
    }

    @Test
    void deleteClothingItemRejectsItemReferencedByPost() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/post-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertPost(userId, List.of(clothingItem.getId()));

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_IN_USE"));
    }

    @Test
    void deleteClothingItemIgnoresItemReferencedOnlyByDeletedPost() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/deleted-post-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertPost(userId, List.of(clothingItem.getId()), "deleted");

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()));

        assertThat(clothingItemRepository.findById(clothingItem.getId())).isEmpty();
    }

    @Test
    void deleteClothingItemRejectsItemReferencedByMarketplaceItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/marketplace-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertMarketplaceItem(userId, clothingItem.getId(), "active");

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_IN_USE"));
    }

    @Test
    void deleteClothingItemIgnoresItemReferencedOnlyByRemovedMarketplaceItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/removed-marketplace-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertMarketplaceItem(userId, clothingItem.getId(), "removed");
        assertThat(jdbcTemplate.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1
                FROM marketplace_items
                WHERE clothing_item_id = ?
                  AND status <> 'removed'
            )
            """,
            Boolean.class,
            clothingItem.getId()
        )).isFalse();
        assertThat(jdbcTemplate.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM outfits WHERE ? = ANY(clothing_item_ids))",
            Boolean.class,
            clothingItem.getId()
        )).isFalse();
        assertThat(jdbcTemplate.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM posts WHERE status <> 'deleted' AND ? = ANY(clothing_item_ids))",
            Boolean.class,
            clothingItem.getId()
        )).isFalse();
        assertThat(jdbcTemplate.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM recommendations WHERE ? = ANY(recommended_item_ids))",
            Boolean.class,
            clothingItem.getId()
        )).isFalse();
        assertThat(referenceValidationService.hasBlockingClothingItemReferences(clothingItem.getId())).isFalse();

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()));

        assertThat(clothingItemRepository.findById(clothingItem.getId())).isEmpty();
    }

    @Test
    void deleteClothingItemIgnoresItemReferencedOnlyByPersistedRecommendation() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        ClothingItemEntity clothingItem = persistClothingItem(
            userId,
            "https://example.com/recommendation-ref.jpg",
            ClothingCategory.TOP,
            ClothingSeason.SPRING,
            Instant.parse("2025-01-03T10:30:00Z")
        );
        insertRecommendation(userId, List.of(clothingItem.getId()));

        mockMvc.perform(delete("/closet/items/{clothingItemId}", clothingItem.getId())
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.deleted").value(true))
            .andExpect(jsonPath("$.data.id").value(clothingItem.getId().toString()));

        assertThat(clothingItemRepository.findById(clothingItem.getId())).isEmpty();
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

    private ClothingItemEntity persistClothingItem(
        UUID userId,
        String imageUrl,
        ClothingCategory category,
        ClothingSeason season,
        Instant createdAt
    ) {
        ClothingItemEntity entity = new ClothingItemEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(userId);
        entity.setTitle("Closet item");
        entity.setImageUrl(imageUrl);
        entity.setCategory(category);
        entity.setColor("black");
        entity.setMaterial("cotton");
        entity.setPattern("solid");
        entity.setSeason(season);
        entity.setStyleTags(new String[] {"casual"});
        entity.setBrand("WearHouse");
        entity.setCreatedAt(createdAt);
        entity.setUpdatedAt(createdAt);
        return clothingItemRepository.save(entity);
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
            statement.setString(3, "Referenced Outfit");
            statement.setString(4, "Closet delete blocker");
            statement.setArray(5, uuidArray(connection, clothingItemIds));
            statement.setTimestamp(6, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            statement.setTimestamp(7, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            return statement;
        });
        return outfitId;
    }

    private UUID insertPost(UUID authorUserId, List<UUID> clothingItemIds) throws SQLException {
        return insertPost(authorUserId, clothingItemIds, "active");
    }

    private UUID insertPost(UUID authorUserId, List<UUID> clothingItemIds, String status) throws SQLException {
        UUID postId = UUID.randomUUID();
        jdbcTemplate.update(connection -> {
            var statement = connection.prepareStatement(
                """
                INSERT INTO posts (
                    id,
                    author_user_id,
                    title,
                    content,
                    outfit_id,
                    clothing_item_ids,
                    media_asset_ids,
                    visibility,
                    created_at,
                    updated_at,
                    status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """
            );
            statement.setObject(1, postId);
            statement.setObject(2, authorUserId);
            statement.setString(3, "Referenced Post");
            statement.setString(4, "Closet delete blocker");
            statement.setObject(5, null);
            statement.setArray(6, uuidArray(connection, clothingItemIds));
            statement.setArray(7, null);
            statement.setString(8, "public");
            statement.setTimestamp(9, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            statement.setTimestamp(10, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            statement.setString(11, status);
            return statement;
        });
        return postId;
    }

    private UUID insertMarketplaceItem(UUID sellerUserId, UUID clothingItemId, String status) {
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
            "Referenced Listing",
            "Closet delete blocker",
            45000,
            "KRW",
            "good",
            status,
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"))
        );
        return marketplaceItemId;
    }

    private UUID insertRecommendation(UUID userId, List<UUID> recommendedItemIds) throws SQLException {
        UUID recommendationId = UUID.randomUUID();
        jdbcTemplate.update(connection -> {
            var statement = connection.prepareStatement(
                """
                INSERT INTO recommendations (
                    id,
                    user_id,
                    recommendation_type,
                    generated_at,
                    context,
                    recommended_item_ids,
                    rationale,
                    confidence_score,
                    status
                ) VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?)
                """
            );
            statement.setObject(1, recommendationId);
            statement.setObject(2, userId);
            statement.setString(3, "outfit_suggestion");
            statement.setTimestamp(4, java.sql.Timestamp.from(Instant.parse("2025-01-05T10:30:00Z")));
            statement.setString(5, "{\"occasion\":null,\"weatherCondition\":null,\"temperatureCelsius\":null,\"preferredStyle\":null,\"excludedItemIds\":null,\"sourceOutfitId\":null}");
            statement.setArray(6, uuidArray(connection, recommendedItemIds));
            statement.setString(7, null);
            statement.setObject(8, null);
            statement.setString(9, "generated");
            return statement;
        });
        return recommendationId;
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
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.BLACK.getRGB());
        image.setRGB(1, 1, Color.WHITE.getRGB());

        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", outputStream);
        return outputStream.toByteArray();
    }

    private String stableImageUrl(MediaStorageNamespace namespace, UUID mediaAssetId) {
        return "s3://wearhouse-storage/media/" + namespace.pathSegment() + "/2026/06/02/" + mediaAssetId + ".jpg";
    }

    private String signedUrl(UUID mediaAssetId, String suffix) {
        return "https://media.warehouse.app/media/" + mediaAssetId
            + ".jpg?signature=" + suffix
            + "&expires_at=2025-01-15T10:40:00Z";
    }
}
