package modules.community.controller;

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
import modules.community.entity.CommentEntity;
import modules.community.entity.PostEntity;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;
import modules.community.repository.CommentRepository;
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
class CommentControllerIntegrationTest {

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
    private CommentRepository commentRepository;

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
    void createCommentWithValidPayloadUsesAuthenticatedUser() throws Exception {
        UUID authorId = UUID.randomUUID();
        UUID commenterId = UUID.randomUUID();
        insertUser(authorId);
        insertUser(commenterId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(post("/posts/{postId}/comments", postEntity.getId())
                .header("Authorization", bearerToken(commenterId))
                .contentType("application/json")
                .content("""
                    {
                      "content_text": "Nice outfit."
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.post_id").value(postEntity.getId().toString()))
            .andExpect(jsonPath("$.data.user_id").value(commenterId.toString()))
            .andExpect(jsonPath("$.data.content_text").value("Nice outfit."));
    }

    @Test
    void createCommentRejectsMissingPost() throws Exception {
        UUID commenterId = UUID.randomUUID();
        insertUser(commenterId);

        mockMvc.perform(post("/posts/{postId}/comments", UUID.randomUUID())
                .header("Authorization", bearerToken(commenterId))
                .contentType("application/json")
                .content("""
                    {
                      "content_text": "Nice outfit."
                    }
                    """))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("POST_NOT_FOUND"));
    }

    @Test
    void createCommentRejectsInaccessiblePost() throws Exception {
        UUID authorId = UUID.randomUUID();
        UUID commenterId = UUID.randomUUID();
        insertUser(authorId);
        insertUser(commenterId);
        PostEntity privatePost = persistPost(authorId, PostVisibility.PRIVATE, Instant.parse("2025-01-03T10:30:00Z"), "private");

        mockMvc.perform(post("/posts/{postId}/comments", privatePost.getId())
                .header("Authorization", bearerToken(commenterId))
                .contentType("application/json")
                .content("""
                    {
                      "content_text": "Nice outfit."
                    }
                    """))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("POST_ACCESS_DENIED"));
    }

    @Test
    void getCommentsListsCommentsForVisiblePost() throws Exception {
        UUID authorId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        UUID commenterOneId = UUID.randomUUID();
        UUID commenterTwoId = UUID.randomUUID();
        insertUser(authorId);
        insertUser(viewerId);
        insertUser(commenterOneId);
        insertUser(commenterTwoId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        persistComment(postEntity.getId(), commenterOneId, "first", Instant.parse("2025-01-03T10:35:00Z"));
        persistComment(postEntity.getId(), commenterTwoId, "second", Instant.parse("2025-01-03T10:36:00Z"));

        MvcResult mvcResult = mockMvc.perform(get("/posts/{postId}/comments", postEntity.getId())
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
        List<String> returnedPostIds = response.path("items").findValuesAsText("post_id");
        assertThat(returnedPostIds).containsExactly(postEntity.getId().toString(), postEntity.getId().toString());
    }

    @Test
    void getCommentsAppliesPaginationBehavior() throws Exception {
        UUID authorId = UUID.randomUUID();
        insertUser(authorId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");
        persistComment(postEntity.getId(), authorId, "one", Instant.parse("2025-01-03T10:35:00Z"));
        persistComment(postEntity.getId(), authorId, "two", Instant.parse("2025-01-03T10:36:00Z"));
        persistComment(postEntity.getId(), authorId, "three", Instant.parse("2025-01-03T10:37:00Z"));

        MvcResult mvcResult = mockMvc.perform(get("/posts/{postId}/comments", postEntity.getId())
                .header("Authorization", bearerToken(authorId))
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
    }

    @Test
    void createCommentRejectsNonCanonicalFields() throws Exception {
        UUID authorId = UUID.randomUUID();
        UUID commenterId = UUID.randomUUID();
        insertUser(authorId);
        insertUser(commenterId);
        PostEntity postEntity = persistPost(authorId, PostVisibility.PUBLIC, Instant.parse("2025-01-03T10:30:00Z"), "public");

        mockMvc.perform(post("/posts/{postId}/comments", postEntity.getId())
                .header("Authorization", bearerToken(commenterId))
                .contentType("application/json")
                .content("""
                    {
                      "user_id": "550e8400-e29b-41d4-a716-446655440999",
                      "content_text": "Nice outfit."
                    }
                    """))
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

    private CommentEntity persistComment(UUID postId, UUID userId, String contentText, Instant createdAt) {
        CommentEntity commentEntity = new CommentEntity();
        commentEntity.setId(UUID.randomUUID());
        commentEntity.setPostId(postId);
        commentEntity.setUserId(userId);
        commentEntity.setContentText(contentText);
        commentEntity.setCreatedAt(createdAt);
        return commentRepository.save(commentEntity);
    }

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }
}
