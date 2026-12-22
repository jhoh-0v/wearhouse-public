package modules.recommendation.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.math.BigInteger;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import modules.closet.entity.ClothingCategory;
import modules.community.support.JwtTestTokenFactory;
import modules.recommendation.entity.FeedbackType;
import modules.recommendation.entity.RecommendationFeedbackEntity;
import modules.recommendation.entity.RecommendationType;
import modules.recommendation.repository.RecommendationFeedbackRepository;
import modules.recommendation.repository.RecommendationRepository;
import modules.recommendation.service.DefaultRecommendationAiEngine;
import modules.recommendation.service.IntermediateRecommendationOutput;
import modules.support.PostgresTestContainerSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.SpyBean;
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
class RecommendationControllerIntegrationTest {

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
    private RecommendationRepository recommendationRepository;

    @Autowired
    private RecommendationFeedbackRepository recommendationFeedbackRepository;

    @Autowired
    private DataSource dataSource;

    @SpyBean
    private DefaultRecommendationAiEngine recommendationAiEngine;

    @BeforeEach
    void cleanDatabase() {
        jdbcTemplate.execute("DELETE FROM recommendation_feedback");
        jdbcTemplate.execute("DELETE FROM recommendations");
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM chat_rooms");
        jdbcTemplate.execute("DELETE FROM marketplace_items");
        jdbcTemplate.execute("DELETE FROM comments");
        jdbcTemplate.execute("DELETE FROM post_reports");
        jdbcTemplate.execute("DELETE FROM post_hides");
        jdbcTemplate.execute("DELETE FROM post_bookmarks");
        jdbcTemplate.execute("DELETE FROM post_likes");
        jdbcTemplate.execute("DELETE FROM posts");
        jdbcTemplate.execute("DELETE FROM media_assets");
        jdbcTemplate.execute("DELETE FROM outfits");
        jdbcTemplate.execute("DELETE FROM clothing_items");
        jdbcTemplate.execute("DELETE FROM user_blocks");
        jdbcTemplate.execute("DELETE FROM users");
        org.mockito.Mockito.reset(recommendationAiEngine);
    }

    @Test
    void generateRecommendationWithValidOwnedInputs() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID thirdItemId = insertClothingItem(userId, Instant.parse("2025-01-03T10:00:00Z"));
        UUID outfitId = insertOutfit(userId, List.of(firstItemId, secondItemId));

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "occasion": "work",
                      "preferred_style": "minimal",
                      "excluded_item_ids": ["%s"],
                      "source_outfit_id": "%s"
                    }
                    """.formatted(thirdItemId, outfitId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.recommendation_type").value("outfit_suggestion"))
            .andExpect(jsonPath("$.data.context.source_outfit_id").value(outfitId.toString()))
            .andExpect(jsonPath("$.data.context.excluded_item_ids[0]").value(thirdItemId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(firstItemId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(secondItemId.toString()));
    }

    @Test
    void generateRecommendationRejectsInvalidSourceOutfitOwnership() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID otherItemId = insertClothingItem(otherUserId, Instant.parse("2025-01-03T10:00:00Z"));
        UUID otherOutfitId = insertOutfit(otherUserId, List.of(otherItemId));

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "excluded_item_ids": ["%s"],
                      "source_outfit_id": "%s"
                    }
                    """.formatted(secondItemId, otherOutfitId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("OUTFIT_ACCESS_DENIED"));
    }

    @Test
    void generateRecommendationWithActiveMarketplaceContextReturnsOwnedComplementsOnly() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        insertUser(userId);
        insertUser(sellerId);
        UUID duplicateTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID bottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID shoesId = insertClothingItem(userId, ClothingCategory.SHOES, Instant.parse("2025-01-03T10:00:00Z"));
        UUID sellerTopId = insertClothingItem(sellerId, ClothingCategory.TOP, Instant.parse("2025-01-04T10:00:00Z"));
        UUID marketplaceItemId = insertMarketplaceItem(sellerId, sellerTopId, "active");

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "occasion": "daily",
                      "preferred_style": "minimal",
                      "source_marketplace_item_id": "%s"
                    }
                    """.formatted(marketplaceItemId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.context.source_marketplace_item_id").value(marketplaceItemId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(bottomId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(shoesId.toString()));

        assertThat(recommendationRepository.findAll().getFirst().getRecommendedItemIds())
            .contains(bottomId, shoesId)
            .doesNotContain(sellerTopId, duplicateTopId);
    }

    @Test
    void generateRecommendationRejectsInactiveMarketplaceContext() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sellerId = UUID.randomUUID();
        insertUser(userId);
        insertUser(sellerId);
        insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID sellerTopId = insertClothingItem(sellerId, ClothingCategory.TOP, Instant.parse("2025-01-03T10:00:00Z"));
        UUID marketplaceItemId = insertMarketplaceItem(sellerId, sellerTopId, "sold");

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "source_marketplace_item_id": "%s"
                    }
                    """.formatted(marketplaceItemId)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("MARKETPLACE_ITEM_NOT_ACTIVE"));
    }

    @Test
    void generateRecommendationFromVisiblePostUsesAuthenticatedUsersClosetOnly() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sourceAuthorId = UUID.randomUUID();
        insertUser(userId);
        insertUser(sourceAuthorId);
        UUID userTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID userBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID sourceAuthorItemId = insertClothingItem(sourceAuthorId, ClothingCategory.TOP, Instant.parse("2025-01-03T10:00:00Z"));
        UUID sourcePostId = insertPost(
            sourceAuthorId,
            "public",
            List.of(sourceAuthorItemId),
            List.of("minimal", "dailylook")
        );

        mockMvc.perform(post("/recommendations/from-post")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "source_post_id": "%s",
                      "occasion": "daily"
                    }
                    """.formatted(sourcePostId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.context.source_post_id").value(sourcePostId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(userTopId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(userBottomId.toString()));
    }

    @Test
    void generateRecommendationFromPostRejectsInaccessibleSourcePost() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sourceAuthorId = UUID.randomUUID();
        insertUser(userId);
        insertUser(sourceAuthorId);
        UUID userTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID userBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        insertClothingItem(sourceAuthorId, ClothingCategory.TOP, Instant.parse("2025-01-03T10:00:00Z"));
        UUID sourcePostId = insertPost(sourceAuthorId, "private", List.of(), List.of("minimal"));

        mockMvc.perform(post("/recommendations/from-post")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "source_post_id": "%s",
                      "excluded_item_ids": ["%s"]
                    }
                    """.formatted(sourcePostId, userBottomId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));
    }

    @Test
    void generateRecommendationFromPostRejectsPrivateAccountSourceAuthor() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID sourceAuthorId = UUID.randomUUID();
        insertUser(userId);
        insertUser(sourceAuthorId);
        insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID sourcePostId = insertPost(sourceAuthorId, "public", List.of(), List.of("minimal"));
        jdbcTemplate.update("UPDATE users SET account_visibility = 'private' WHERE id = ?", sourceAuthorId);

        mockMvc.perform(post("/recommendations/from-post")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "source_post_id": "%s"
                    }
                    """.formatted(sourcePostId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));
    }

    @Test
    void generateRecommendationRejectsInvalidExcludedItemOwnership() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);
        insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID otherUsersItemId = insertClothingItem(otherUserId, Instant.parse("2025-01-03T10:00:00Z"));

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "excluded_item_ids": ["%s"]
                    }
                    """.formatted(otherUsersItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_ITEM_REFERENCE_INVALID"));
    }

    @Test
    void generateRecommendationRejectsDuplicateExcludedItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "excluded_item_ids": ["%s", "%s"]
                    }
                    """.formatted(firstItemId, firstItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_INVALID_CONTEXT"));
    }

    @Test
    void generateRecommendationRejectsAiOutputWithDuplicateRecommendedItems() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                firstItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_GENERATION_FAILED"));
    }

    @Test
    void generateRecommendationDiversifiesWhenAiRepeatsRecentCombination() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID recentTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID recentBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID freshTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-03T10:00:00Z"));
        UUID freshBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-04T10:00:00Z"));
        insertRecommendation(userId, List.of(recentTopId, recentBottomId));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                recentTopId,
                recentBottomId,
                null,
                null,
                "Repeated recommendation from AI.",
                0.8
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(freshTopId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(freshBottomId.toString()));
    }

    @Test
    void generateRecommendationRejectsAiOutputThatReferencesNonExistentItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID missingItemId = UUID.randomUUID();

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                missingItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_ITEM_REFERENCE_INVALID"));
    }

    @Test
    void generateRecommendationRejectsAiOutputThatReferencesAnotherUsersItem() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(userId);
        insertUser(otherUserId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID otherUsersItemId = insertClothingItem(otherUserId, Instant.parse("2025-01-03T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                otherUsersItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_ITEM_REFERENCE_INVALID"));
    }

    @Test
    void generateRecommendationRejectsAiOutputThatIncludesExcludedItemIds() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID excludedItemId = insertClothingItem(userId, Instant.parse("2025-01-03T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                excludedItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "excluded_item_ids": ["%s"]
                    }
                    """.formatted(excludedItemId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_ITEM_REFERENCE_INVALID"));
    }

    @Test
    void generateRecommendationRejectsAiOutputThatReferencesNonRemovedMarketplaceItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID soldItemId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        insertMarketplaceItem(userId, soldItemId, "sold");

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                soldItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_ITEM_REFERENCE_INVALID"));
    }

    @Test
    void generateRecommendationAllowsRemovedMarketplaceItem() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID removedListingItemId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        insertMarketplaceItem(userId, removedListingItemId, "removed");

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                removedListingItemId,
                null,
                null,
                null,
                null
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(firstItemId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(removedListingItemId.toString()));
    }

    @Test
    void generateRecommendationRejectsAiOutputWithOutOfRangeConfidenceScore() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstItemId,
                secondItemId,
                null,
                null,
                "Invalid confidence",
                1.01
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_GENERATION_FAILED"));
    }

    @Test
    void generateRecommendationRejectsCategoryIncompatibleAiOutput() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-02T10:00:00Z"));
        insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-03T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                firstTopId,
                secondTopId,
                null,
                null,
                "Two tops are not a valid outfit skeleton.",
                0.7
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_GENERATION_FAILED"));
    }

    @Test
    void generateRecommendationFallsBackToOuterwearWhenColdWeatherAiOutputOmitsIt() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID topId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID bottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID outerwearId = insertClothingItem(userId, ClothingCategory.OUTERWEAR, Instant.parse("2025-01-03T10:00:00Z"));
        UUID bootsId = insertClothingItem(userId, ClothingCategory.BOOTS, Instant.parse("2025-01-04T10:00:00Z"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                topId,
                bottomId,
                null,
                bootsId,
                "AI omitted outerwear despite cold rain.",
                0.8
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "occasion": "야외 활동",
                      "preferred_style": "outdoor",
                      "weather_condition": "비",
                      "temperature_celsius": 8
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(topId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(bottomId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[2]").value(outerwearId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[3]").value(bootsId.toString()));
    }

    @Test
    void generateRecommendationFallsBackWhenExerciseAiOutputUsesFormalOutfit() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID formalTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-01T10:00:00Z"));
        UUID formalBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-02T10:00:00Z"));
        UUID sportTopId = insertClothingItem(userId, ClothingCategory.TOP, Instant.parse("2025-01-03T10:00:00Z"));
        UUID sportBottomId = insertClothingItem(userId, ClothingCategory.BOTTOM, Instant.parse("2025-01-04T10:00:00Z"));
        updateClothingItemMetadata(formalTopId, "White dress shirt", List.of("business", "formal"));
        updateClothingItemMetadata(formalBottomId, "Black slacks", List.of("business", "formal"));
        updateClothingItemMetadata(sportTopId, "White sport training tee", List.of("sporty"));
        updateClothingItemMetadata(sportBottomId, "Gray training shorts", List.of("sporty"));

        org.mockito.Mockito.doReturn(new IntermediateRecommendationOutput(
                formalTopId,
                formalBottomId,
                null,
                null,
                "AI picked a formal outfit for exercise.",
                0.8
            ))
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "occasion": "exercise",
                      "preferred_style": "sporty",
                      "weather_condition": "clear",
                      "temperature_celsius": 23
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.recommended_item_ids[0]").value(sportTopId.toString()))
            .andExpect(jsonPath("$.data.recommended_item_ids[1]").value(sportBottomId.toString()));
    }

    @Test
    void generateRecommendationRejectsMissingAiOutputStructure() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));

        org.mockito.Mockito.doReturn(null)
            .when(recommendationAiEngine)
            .generate(any(), any(), any(), any(), any(), any());

        mockMvc.perform(post("/recommendations/generate")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_GENERATION_FAILED"));
    }

    @Test
    void createFeedbackForOwnRecommendation() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID recommendationId = insertRecommendation(userId, List.of(firstItemId, secondItemId));

        mockMvc.perform(post("/recommendations/{recommendationId}/feedback", recommendationId)
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "feedback_type": "like"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.recommendation_id").value(recommendationId.toString()))
            .andExpect(jsonPath("$.data.user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.feedback_type").value("like"));
    }

    @Test
    void createFeedbackRejectsAnotherUsersRecommendation() throws Exception {
        UUID ownerUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerUserId);
        insertUser(otherUserId);
        UUID firstItemId = insertClothingItem(ownerUserId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(ownerUserId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID recommendationId = insertRecommendation(ownerUserId, List.of(firstItemId, secondItemId));

        mockMvc.perform(post("/recommendations/{recommendationId}/feedback", recommendationId)
                .header("Authorization", bearerToken(otherUserId))
                .contentType("application/json")
                .content("""
                    {
                      "feedback_type": "dislike"
                    }
                    """))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("RECOMMENDATION_NOT_FOUND"));
    }

    @Test
    void feedbackIsIdempotentAndUpdatesExistingRecord() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        UUID firstItemId = insertClothingItem(userId, Instant.parse("2025-01-01T10:00:00Z"));
        UUID secondItemId = insertClothingItem(userId, Instant.parse("2025-01-02T10:00:00Z"));
        UUID recommendationId = insertRecommendation(userId, List.of(firstItemId, secondItemId));

        mockMvc.perform(post("/recommendations/{recommendationId}/feedback", recommendationId)
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "feedback_type": "like"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.feedback_type").value("like"));

        mockMvc.perform(post("/recommendations/{recommendationId}/feedback", recommendationId)
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "feedback_type": "neutral"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.feedback_type").value("neutral"));

        List<RecommendationFeedbackEntity> feedbackEntities = recommendationFeedbackRepository.findAll();
        assertThat(feedbackEntities).hasSize(1);
        assertThat(feedbackEntities.get(0).getFeedbackType()).isEqualTo(FeedbackType.neutral);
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
        return insertClothingItem(userId, ClothingCategory.TOP, createdAt);
    }

    private UUID insertClothingItem(UUID userId, ClothingCategory category, Instant createdAt) {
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
            category.name().toLowerCase(),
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

    private void updateClothingItemMetadata(UUID clothingItemId, String title, List<String> styleTags) throws SQLException {
        jdbcTemplate.update(connection -> {
            var statement = connection.prepareStatement(
                """
                UPDATE clothing_items
                   SET title = ?,
                       style_tags = ?
                 WHERE id = ?
                """
            );
            statement.setString(1, title);
            statement.setArray(2, textArray(connection, styleTags));
            statement.setObject(3, clothingItemId);
            return statement;
        });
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
            "Recommendation availability listing",
            null,
            java.math.BigDecimal.valueOf(12000),
            "KRW",
            "good",
            status,
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z"))
        );
        return marketplaceItemId;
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
            statement.setString(4, "Recommendation seed");
            statement.setArray(5, uuidArray(connection, clothingItemIds));
            statement.setTimestamp(6, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            statement.setTimestamp(7, java.sql.Timestamp.from(Instant.parse("2025-01-01T00:00:00Z")));
            return statement;
        });
        return outfitId;
    }

    private UUID insertPost(
        UUID authorUserId,
        String visibility,
        List<UUID> clothingItemIds,
        List<String> hashtags
    ) throws SQLException {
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
                    hashtags,
                    visibility,
                    created_at,
                    updated_at,
                    status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """
            );
            statement.setObject(1, postId);
            statement.setObject(2, authorUserId);
            statement.setString(3, "Source style post");
            statement.setString(4, "Source post content for style recommendation.");
            statement.setObject(5, null);
            statement.setArray(6, uuidArray(connection, clothingItemIds));
            statement.setNull(7, java.sql.Types.ARRAY);
            statement.setArray(8, textArray(connection, hashtags));
            statement.setString(9, visibility);
            statement.setTimestamp(10, java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z")));
            statement.setTimestamp(11, java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z")));
            statement.setString(12, "active");
            return statement;
        });
        return postId;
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
            statement.setString(3, RecommendationType.outfit_suggestion.name());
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

    private Array textArray(Connection connection, List<String> values) throws SQLException {
        return connection.createArrayOf("text", values.toArray(String[]::new));
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }
}
