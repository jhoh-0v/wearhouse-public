package modules.community.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.math.BigInteger;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.entity.PostEntity;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;
import modules.community.repository.PostRepository;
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
class PostControllerIntegrationTest {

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
    private PostRepository postRepository;

    @Autowired
    private JwtProperties jwtProperties;

    @BeforeEach
    void cleanDatabase() {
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
    }

    @Test
    void createPostWithValidCanonicalPayloadDerivesAuthorUserId() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        String token = bearerToken(userId);

        MvcResult mvcResult = mockMvc.perform(post("/posts")
                .header("Authorization", token)
                .contentType("application/json")
                .content("""
                    {
                      "title": "Weekend casual look",
                      "content": "I wore this outfit today and liked the silhouette.",
                      "hashtags": ["DailyLook", "#minimal", "minimal"],
                      "visibility": "public"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.author_user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.hashtags[0]").value("dailylook"))
            .andExpect(jsonPath("$.data.hashtags[1]").value("minimal"))
            .andExpect(jsonPath("$.data.comment_count").value(0))
            .andExpect(jsonPath("$.data.like_count").value(0))
            .andExpect(jsonPath("$.data.liked_by_me").value(false))
            .andExpect(jsonPath("$.data.bookmark_count").value(0))
            .andExpect(jsonPath("$.data.bookmarked_by_me").value(false))
            .andExpect(jsonPath("$.data.visibility").value("public"))
            .andExpect(jsonPath("$.data.status").value("active"))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        assertThat(UUID.fromString(response.path("data").path("id").asText())).isNotNull();
    }

    @Test
    void likeAndUnlikePostAreIdempotentAndUpdateInteractionState() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(post("/posts/{postId}/like", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.post_id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.data.like_count").value(1))
            .andExpect(jsonPath("$.data.liked_by_me").value(true));

        mockMvc.perform(post("/posts/{postId}/like", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.like_count").value(1))
            .andExpect(jsonPath("$.data.liked_by_me").value(true));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.like_count").value(1))
            .andExpect(jsonPath("$.data.liked_by_me").value(true));

        mockMvc.perform(delete("/posts/{postId}/like", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.like_count").value(0))
            .andExpect(jsonPath("$.data.liked_by_me").value(false));
    }

    @Test
    void bookmarkAndUnbookmarkPostAreIdempotentAndBookmarkedFeedListsSavedPosts() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(post("/posts/{postId}/bookmark", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.post_id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.data.bookmark_count").value(1))
            .andExpect(jsonPath("$.data.bookmarked_by_me").value(true));

        mockMvc.perform(post("/posts/{postId}/bookmark", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.bookmark_count").value(1))
            .andExpect(jsonPath("$.data.bookmarked_by_me").value(true));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.bookmark_count").value(1))
            .andExpect(jsonPath("$.data.bookmarked_by_me").value(true));

        mockMvc.perform(get("/posts/bookmarks")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.items[0].bookmarked_by_me").value(true))
            .andExpect(jsonPath("$.pagination.total_items").value(1));

        mockMvc.perform(delete("/posts/{postId}/bookmark", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.bookmark_count").value(0))
            .andExpect(jsonPath("$.data.bookmarked_by_me").value(false));
    }

    @Test
    void hideAndUnhidePostAreIdempotentAndOnlyRemovePostFromFeedAndDiscovery() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        insertPostBookmark(publicPost.getId(), viewerId, Instant.parse("2025-01-04T00:00:00Z"));

        mockMvc.perform(post("/posts/{postId}/hide", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.post_id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.data.hidden_by_me").value(true));

        mockMvc.perform(post("/posts/{postId}/hide", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.hidden_by_me").value(true));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM post_hides", Integer.class)).isEqualTo(1);

        mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(0));

        mockMvc.perform(get("/posts/discover")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(0));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(publicPost.getId().toString()));

        mockMvc.perform(get("/posts/bookmarks")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.pagination.total_items").value(1));

        mockMvc.perform(delete("/posts/{postId}/hide", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.hidden_by_me").value(false));

        mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.pagination.total_items").value(1));
    }

    @Test
    void reportPostIsIdempotentAndRejectsOwnPost() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(post("/posts/{postId}/report", publicPost.getId())
                .header("Authorization", bearerToken(viewerId))
                .contentType("application/json")
                .content("""
                    {
                      "reason": "spam",
                      "detail": "Repeated promotional content."
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.post_id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.data.reporter_user_id").value(viewerId.toString()))
            .andExpect(jsonPath("$.data.reason").value("spam"))
            .andExpect(jsonPath("$.data.detail").value("Repeated promotional content."));

        mockMvc.perform(post("/posts/{postId}/report", publicPost.getId())
                .header("Authorization", bearerToken(viewerId))
                .contentType("application/json")
                .content("""
                    {
                      "reason": "scam",
                      "detail": "This second report should not create another row."
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.reason").value("spam"));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM post_reports", Integer.class)).isEqualTo(1);

        mockMvc.perform(post("/posts/{postId}/report", publicPost.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "reason": "other"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("POST_REPORT_SELF_FORBIDDEN"));
    }

    @Test
    void blockedAuthorsAreHiddenFromFeedDetailAndBookmarkedFeed() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        insertPostBookmark(publicPost.getId(), viewerId, Instant.parse("2025-01-04T00:00:00Z"));
        insertUserBlock(viewerId, authorId);

        mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(0));

        mockMvc.perform(get("/posts/bookmarks")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(0));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));
    }

    @Test
    void privateAccountAuthorsAreHiddenFromOtherUsersEvenWithPublicPosts() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        jdbcTemplate.update("UPDATE users SET account_visibility = 'private' WHERE id = ?", authorId);
        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(0));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(authorId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(publicPost.getId().toString()));
    }

    @Test
    void getPostsCanSortByPopularity() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        UUID likerOneId = UUID.randomUUID();
        UUID likerTwoId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);
        insertUser(likerOneId);
        insertUser(likerTwoId);

        PostEntity newestPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "newest");
        PostEntity popularPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-01T10:30:00Z"), "popular");
        insertPostLike(popularPost.getId(), likerOneId);
        insertPostLike(popularPost.getId(), likerTwoId);

        MvcResult mvcResult = mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("sort", "popular")
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(popularPost.getId().toString()))
            .andExpect(jsonPath("$.items[0].comment_count").value(0))
            .andExpect(jsonPath("$.items[0].like_count").value(2))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedIds = response.path("items").findValuesAsText("id");
        assertThat(returnedIds).containsExactly(popularPost.getId().toString(), newestPost.getId().toString());
    }

    @Test
    void discoverPostsExcludeUnavailableContentAndOrderByEngagement() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorOneId = UUID.randomUUID();
        UUID authorTwoId = UUID.randomUUID();
        UUID authorThreeId = UUID.randomUUID();
        UUID privateAuthorId = UUID.randomUUID();
        UUID blockedAuthorId = UUID.randomUUID();
        UUID likerOneId = UUID.randomUUID();
        UUID likerTwoId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorOneId);
        insertUser(authorTwoId);
        insertUser(authorThreeId);
        insertUser(privateAuthorId);
        insertUser(blockedAuthorId);
        insertUser(likerOneId);
        insertUser(likerTwoId);
        jdbcTemplate.update("UPDATE users SET account_visibility = 'private' WHERE id = ?", privateAuthorId);

        PostEntity popularPost = persistPost(authorOneId, PostVisibility.PUBLIC, Instant.parse("2025-01-01T10:30:00Z"), "popular");
        PostEntity commentedPost = persistPost(authorTwoId, PostVisibility.PUBLIC, Instant.parse("2025-01-02T10:30:00Z"), "commented");
        PostEntity latestPost = persistPost(authorThreeId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "latest");
        PostEntity hiddenPost = persistPost(authorOneId, PostVisibility.PUBLIC, Instant.parse("2025-01-04T10:30:00Z"), "hidden");
        PostEntity ownPost = persistPost(viewerId, PostVisibility.PUBLIC, Instant.parse("2025-01-05T10:30:00Z"), "own");
        PostEntity privateAuthorPost = persistPost(privateAuthorId, PostVisibility.PUBLIC, Instant.parse("2025-01-06T10:30:00Z"), "private author");
        PostEntity blockedPost = persistPost(blockedAuthorId, PostVisibility.PUBLIC, Instant.parse("2025-01-07T10:30:00Z"), "blocked");
        persistPost(authorTwoId, PostVisibility.PRIVATE, Instant.parse("2025-01-08T10:30:00Z"), "private post");

        insertPostLike(popularPost.getId(), likerOneId);
        insertPostLike(popularPost.getId(), likerTwoId);
        insertComment(commentedPost.getId(), viewerId);
        insertPostLike(hiddenPost.getId(), likerOneId);
        insertPostLike(hiddenPost.getId(), likerTwoId);
        insertPostLike(ownPost.getId(), likerOneId);
        insertPostLike(privateAuthorPost.getId(), likerOneId);
        insertPostLike(blockedPost.getId(), likerOneId);
        insertPostHide(hiddenPost.getId(), viewerId);
        insertUserBlock(viewerId, blockedAuthorId);

        MvcResult mvcResult = mockMvc.perform(get("/posts/discover")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(3))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedIds = response.path("items").findValuesAsText("id");

        assertThat(returnedIds).containsExactly(
            popularPost.getId().toString(),
            commentedPost.getId().toString(),
            latestPost.getId().toString()
        );
    }

    @Test
    void createPostRejectsNonCanonicalPostFields() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(post("/posts")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "author_user_id": "550e8400-e29b-41d4-a716-446655440999",
                      "content": "I wore this outfit today.",
                      "visibility": "public"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void getPostsListsOnlyPostsVisibleToAuthenticatedUser() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID publicAuthorId = UUID.randomUUID();
        UUID privateAuthorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(publicAuthorId);
        insertUser(privateAuthorId);

        PostEntity publicPost = persistPost(publicAuthorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        PostEntity ownPrivatePost = persistPost(viewerId, PostVisibility.PRIVATE, Instant.parse("2025-01-02T10:30:00Z"), "own private");
        persistPost(privateAuthorId, PostVisibility.PRIVATE, Instant.parse("2025-01-01T10:30:00Z"), "hidden private");

        MvcResult mvcResult = mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(1))
            .andExpect(jsonPath("$.pagination.page_size").value(20))
            .andExpect(jsonPath("$.pagination.total_items").value(2))
            .andExpect(jsonPath("$.pagination.total_pages").value(1))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        List<String> returnedIds = response.path("items")
            .findValuesAsText("id");

        assertThat(returnedIds).containsExactly(publicPost.getId().toString(), ownPrivatePost.getId().toString());
    }

    @Test
    void getPostReturnsVisiblePostById() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);

        PostEntity publicPost = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        insertComment(publicPost.getId(), authorId);

        mockMvc.perform(get("/posts/{postId}", publicPost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(publicPost.getId().toString()))
            .andExpect(jsonPath("$.data.author_user_id").value(authorId.toString()))
            .andExpect(jsonPath("$.data.comment_count").value(1));
    }

    @Test
    void getPostRejectsMissingAndInaccessiblePostsWithCanonicalErrors() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(authorId);

        PostEntity privatePost = persistPost(authorId, PostVisibility.PRIVATE, Instant.parse("2025-01-03T10:30:00Z"), "private");

        mockMvc.perform(get("/posts/{postId}", UUID.randomUUID())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("POST_NOT_FOUND"));

        mockMvc.perform(get("/posts/{postId}", privatePost.getId())
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));
    }

    @Test
    void getPostsAppliesPaginationBehavior() throws Exception {
        UUID viewerId = UUID.randomUUID();
        insertUser(viewerId);

        persistPost(viewerId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "post-3");
        PostEntity secondPagePost = persistPost(viewerId, PostVisibility.PUBLIC, Instant.parse("2025-01-02T10:30:00Z"), "post-2");
        persistPost(viewerId, PostVisibility.PUBLIC, Instant.parse("2025-01-01T10:30:00Z"), "post-1");

        MvcResult mvcResult = mockMvc.perform(get("/posts")
                .header("Authorization", bearerToken(viewerId))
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
        assertThat(response.path("items").get(0).path("id").asText()).isEqualTo(secondPagePost.getId().toString());
    }

    @Test
    void authorUpdatesPostWithCanonicalMutableFields() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        UUID outfitId = insertOutfit(authorId);
        UUID clothingItemIdOne = insertClothingItem(authorId);
        UUID clothingItemIdTwo = insertClothingItem(authorId);
        UUID mediaAssetId = insertMediaAsset(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "title": "Weekend casual look updated",
                      "content": "I updated the caption after wearing this outfit again.",
                      "outfit_id": "%s",
                      "clothing_item_ids": ["%s", "%s"],
                      "media_asset_ids": ["%s"],
                      "visibility": "private",
                      "status": "archived"
                    }
                    """.formatted(outfitId, clothingItemIdOne, clothingItemIdTwo, mediaAssetId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(postEntity.getId().toString()))
            .andExpect(jsonPath("$.data.author_user_id").value(authorId.toString()))
            .andExpect(jsonPath("$.data.title").value("Weekend casual look updated"))
            .andExpect(jsonPath("$.data.content").value("I updated the caption after wearing this outfit again."))
            .andExpect(jsonPath("$.data.outfit_id").value(outfitId.toString()))
            .andExpect(jsonPath("$.data.clothing_item_ids[0]").value(clothingItemIdOne.toString()))
            .andExpect(jsonPath("$.data.clothing_item_ids[1]").value(clothingItemIdTwo.toString()))
            .andExpect(jsonPath("$.data.media_asset_ids[0]").value(mediaAssetId.toString()))
            .andExpect(jsonPath("$.data.visibility").value("private"))
            .andExpect(jsonPath("$.data.status").value("archived"));
    }

    @Test
    void updatePostPreservesUnchangedFieldsAndChangesUpdatedAt() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        UUID outfitId = insertOutfit(authorId);
        UUID clothingItemId = insertClothingItem(authorId);
        UUID mediaAssetId = insertMediaAsset(authorId);

        PostEntity postEntity = new PostEntity();
        postEntity.setId(UUID.randomUUID());
        postEntity.setAuthorUserId(authorId);
        postEntity.setTitle("Original title");
        postEntity.setContent("Original content");
        postEntity.setOutfitId(outfitId);
        postEntity.setClothingItemIds(new UUID[] {clothingItemId});
        postEntity.setMediaAssetIds(new UUID[] {mediaAssetId});
        postEntity.setVisibility(PostVisibility.PUBLIC);
        postEntity.setCreatedAt(Instant.parse("2025-01-03T10:30:00Z"));
        postEntity.setUpdatedAt(Instant.parse("2025-01-03T10:30:00Z"));
        postEntity.setStatus(PostStatus.ACTIVE);
        postRepository.save(postEntity);

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "content": "Updated content only"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.title").value("Original title"))
            .andExpect(jsonPath("$.data.content").value("Updated content only"))
            .andExpect(jsonPath("$.data.outfit_id").value(outfitId.toString()))
            .andExpect(jsonPath("$.data.clothing_item_ids[0]").value(clothingItemId.toString()))
            .andExpect(jsonPath("$.data.media_asset_ids[0]").value(mediaAssetId.toString()))
            .andExpect(jsonPath("$.data.visibility").value("public"))
            .andExpect(jsonPath("$.data.status").value("active"));

        PostEntity updatedPost = postRepository.findById(postEntity.getId()).orElseThrow();
        assertThat(updatedPost.getTitle()).isEqualTo("Original title");
        assertThat(updatedPost.getOutfitId()).isEqualTo(outfitId);
        assertThat(updatedPost.getClothingItemIds()).containsExactly(clothingItemId);
        assertThat(updatedPost.getMediaAssetIds()).containsExactly(mediaAssetId);
        assertThat(updatedPost.getUpdatedAt()).isAfter(Instant.parse("2025-01-03T10:30:00Z"));
    }

    @Test
    void updatePostRejectsNonAuthor() throws Exception {
        UUID authorId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(authorId);
        insertUser(otherUserId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(otherUserId))
                .contentType("application/json")
                .content("""
                    {
                      "content": "Unauthorized update"
                    }
                    """))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_UPDATE_FORBIDDEN"));
    }

    @Test
    void updatePostRejectsMissingPost() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);

        mockMvc.perform(patch("/posts/{postId}", UUID.randomUUID())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "content": "Updated"
                    }
                    """))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("POST_NOT_FOUND"));
    }

    @Test
    void updatePostRejectsInvalidOutfitReference() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "outfit_id": "%s"
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("OUTFIT_NOT_FOUND"));
    }

    @Test
    void updatePostRejectsInvalidClothingItemReference() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "clothing_item_ids": ["%s"]
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("CLOTHING_ITEM_NOT_FOUND"));
    }

    @Test
    void updatePostRejectsInvalidMediaAssetReference() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "media_asset_ids": ["%s"]
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void updatePostRejectsNonCanonicalFields() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "original");

        mockMvc.perform(patch("/posts/{postId}", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
                .contentType("application/json")
                .content("""
                    {
                      "author_user_id": "%s",
                      "content": "Updated"
                    }
                    """.formatted(UUID.randomUUID())))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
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

    private PostEntity persistPost(UUID authorUserId, PostVisibility visibility, Instant createdAt, String content) {
        PostEntity postEntity = new PostEntity();
        postEntity.setId(UUID.randomUUID());
        postEntity.setAuthorUserId(authorUserId);
        postEntity.setTitle(content);
        postEntity.setContent(content);
        postEntity.setOutfitId(null);
        postEntity.setClothingItemIds(null);
        postEntity.setMediaAssetIds(null);
        postEntity.setVisibility(visibility);
        postEntity.setCreatedAt(createdAt);
        postEntity.setUpdatedAt(createdAt);
        postEntity.setStatus(PostStatus.ACTIVE);
        return postRepository.save(postEntity);
    }

    private UUID insertOutfit(UUID userId) throws SQLException {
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
            statement.setString(3, "Source outfit");
            statement.setString(4, "Community post reference");
            statement.setArray(5, uuidArray(connection, List.of()));
            statement.setTimestamp(6, java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z")));
            statement.setTimestamp(7, java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z")));
            return statement;
        });
        return outfitId;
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
            java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z")),
            java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z"))
        );
        return clothingItemId;
    }

    private UUID insertMediaAsset(UUID ownerUserId) {
        UUID mediaAssetId = UUID.randomUUID();
        jdbcTemplate.update(
            """
            INSERT INTO media_assets (
                id,
                owner_user_id,
                media_type,
                storage_url,
                mime_type,
                width,
                height,
                created_at,
                status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            mediaAssetId,
            ownerUserId,
            "image",
            "https://media.warehouse.app/media/" + mediaAssetId + ".jpg?signature=test&expires_at=2025-01-15T10:40:00Z",
            "image/jpeg",
            1080,
            1080,
            java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z")),
            "active"
        );
        return mediaAssetId;
    }

    private void insertPostLike(UUID postId, UUID userId) {
        jdbcTemplate.update(
            """
            INSERT INTO post_likes (
                id,
                post_id,
                user_id,
                created_at
            ) VALUES (?, ?, ?, ?)
            """,
            UUID.randomUUID(),
            postId,
            userId,
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z"))
        );
    }

    private void insertPostBookmark(UUID postId, UUID userId, Instant createdAt) {
        jdbcTemplate.update(
            """
            INSERT INTO post_bookmarks (
                id,
                post_id,
                user_id,
                created_at
            ) VALUES (?, ?, ?, ?)
            """,
            UUID.randomUUID(),
            postId,
            userId,
            java.sql.Timestamp.from(createdAt)
        );
    }

    private void insertPostHide(UUID postId, UUID userId) {
        jdbcTemplate.update(
            """
            INSERT INTO post_hides (
                id,
                post_id,
                user_id,
                created_at
            ) VALUES (?, ?, ?, ?)
            """,
            UUID.randomUUID(),
            postId,
            userId,
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z"))
        );
    }

    private void insertUserBlock(UUID blockerUserId, UUID blockedUserId) {
        jdbcTemplate.update(
            """
            INSERT INTO user_blocks (
                id,
                blocker_user_id,
                blocked_user_id,
                created_at
            ) VALUES (?, ?, ?, ?)
            """,
            UUID.randomUUID(),
            blockerUserId,
            blockedUserId,
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z"))
        );
    }

    private void insertComment(UUID postId, UUID userId) {
        jdbcTemplate.update(
            """
            INSERT INTO comments (
                id,
                post_id,
                user_id,
                content_text,
                created_at
            ) VALUES (?, ?, ?, ?, ?)
            """,
            UUID.randomUUID(),
            postId,
            userId,
            "Nice look.",
            java.sql.Timestamp.from(Instant.parse("2025-01-04T00:00:00Z"))
        );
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
}
