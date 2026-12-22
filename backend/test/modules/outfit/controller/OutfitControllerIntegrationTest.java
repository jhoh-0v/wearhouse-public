package modules.outfit.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.support.JwtTestTokenFactory;
import modules.support.PostgresTestContainerSupport;
import modules.outfit.entity.OutfitEntity;
import modules.outfit.repository.OutfitRepository;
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
class OutfitControllerIntegrationTest {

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
    private OutfitRepository outfitRepository;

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
    void createOutfitWithOwnedClothingItemsReturnsCanonicalOutfit() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, "black");
        UUID secondItemId = insertClothingItem(userId, "white");

        mockMvc.perform(post("/outfits")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "name": "Weekend Casual",
                      "description": "Simple layered look",
                      "clothing_item_ids": ["%s", "%s"]
                    }
                    """.formatted(firstItemId, secondItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.name").value("Weekend Casual"))
            .andExpect(jsonPath("$.data.description").value("Simple layered look"))
            .andExpect(jsonPath("$.data.clothing_item_ids[0]").value(firstItemId.toString()))
            .andExpect(jsonPath("$.data.clothing_item_ids[1]").value(secondItemId.toString()));
    }

    @Test
    void createOutfitRejectsNonCanonicalFields() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID clothingItemId = insertClothingItem(userId, "black");

        mockMvc.perform(post("/outfits")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "user_id": "%s",
                      "clothing_item_ids": ["%s"]
                    }
                    """.formatted(userId, clothingItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void createOutfitRejectsInvalidClothingItemReference() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(post("/outfits")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s"]
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("OUTFIT_INVALID_ITEM_REFERENCE"));
    }

    @Test
    void createOutfitRejectsClothingItemsOwnedByAnotherUser() throws Exception {
        UUID ownerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerId);
        insertUser(otherUserId);
        UUID clothingItemId = insertClothingItem(otherUserId, "navy");

        mockMvc.perform(post("/outfits")
                .header("Authorization", bearerToken(ownerId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s"]
                    }
                    """.formatted(clothingItemId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("OUTFIT_ACCESS_DENIED"));
    }

    @Test
    void getOutfitsListsOnlyAuthenticatedUsersOutfits() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);

        UUID userItemId = insertClothingItem(userId, "black");
        UUID otherItemId = insertClothingItem(otherUserId, "white");

        OutfitEntity newerOutfit = persistOutfit(
            userId,
            "Later",
            "Later look",
            new UUID[] {userItemId},
            Instant.parse("2025-01-03T10:30:00Z")
        );
        OutfitEntity olderOutfit = persistOutfit(
            userId,
            "Earlier",
            "Earlier look",
            new UUID[] {userItemId},
            Instant.parse("2025-01-02T10:30:00Z")
        );
        persistOutfit(
            otherUserId,
            "Other",
            "Other look",
            new UUID[] {otherItemId},
            Instant.parse("2025-01-01T10:30:00Z")
        );

        MvcResult mvcResult = mockMvc.perform(get("/outfits")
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
        assertThat(returnedIds).containsExactly(newerOutfit.getId().toString(), olderOutfit.getId().toString());
    }

    @Test
    void getOutfitsAppliesPaginationBehavior() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID clothingItemId = insertClothingItem(userId, "olive");

        persistOutfit(userId, "Three", null, new UUID[] {clothingItemId}, Instant.parse("2025-01-03T10:30:00Z"));
        OutfitEntity secondPageOutfit = persistOutfit(
            userId,
            "Two",
            null,
            new UUID[] {clothingItemId},
            Instant.parse("2025-01-02T10:30:00Z")
        );
        persistOutfit(userId, "One", null, new UUID[] {clothingItemId}, Instant.parse("2025-01-01T10:30:00Z"));

        MvcResult mvcResult = mockMvc.perform(get("/outfits")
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
        assertThat(response.path("items").get(0).path("id").asText()).isEqualTo(secondPageOutfit.getId().toString());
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

    private OutfitEntity persistOutfit(
        UUID userId,
        String name,
        String description,
        UUID[] clothingItemIds,
        Instant createdAt
    ) {
        OutfitEntity outfitEntity = new OutfitEntity();
        outfitEntity.setId(UUID.randomUUID());
        outfitEntity.setUserId(userId);
        outfitEntity.setName(name);
        outfitEntity.setDescription(description);
        outfitEntity.setClothingItemIds(clothingItemIds);
        outfitEntity.setCreatedAt(createdAt);
        outfitEntity.setUpdatedAt(createdAt);
        return outfitRepository.save(outfitEntity);
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }
}
