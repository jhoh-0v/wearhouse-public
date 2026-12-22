package modules.user.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wearhouse.backend.WearHouseBackendApplication;
import com.wearhouse.backend.config.JwtProperties;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.time.Instant;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.community.support.JwtTestTokenFactory;
import modules.media.service.MediaStorageClient;
import modules.media.service.MediaStorageNamespace;
import modules.support.PostgresTestContainerSupport;
import modules.user.entity.UserEntity;
import modules.user.repository.UserRepository;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;

@SpringBootTest(classes = WearHouseBackendApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UserControllerIntegrationTest {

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
    private UserRepository userRepository;

    @MockBean
    private MediaStorageClient mediaStorageClient;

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

        given(mediaStorageClient.upload(any(MediaStorageNamespace.class), any(UUID.class), anyString(), any(byte[].class)))
            .willAnswer(invocation -> {
                MediaStorageNamespace namespace = invocation.getArgument(0);
                UUID mediaAssetId = invocation.getArgument(1);
                return new MediaStorageClient.StoredObject(
                    stableProfileImageUrl(namespace, mediaAssetId),
                    signedUrl(mediaAssetId, "upload")
                );
            });
        given(mediaStorageClient.regenerateSignedUrl(anyString()))
            .willAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void getUsersMeReturnsAuthenticatedUser() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(get("/users/me")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(userId.toString()))
            .andExpect(jsonPath("$.data.email").value(userId + "@example.com"))
            .andExpect(jsonPath("$.data.username").exists())
            .andExpect(jsonPath("$.data.account_visibility").value("public"))
            .andExpect(jsonPath("$.data.gender").value("prefer_not_to_say"))
            .andExpect(jsonPath("$.data.age_group").value("twenties"));
    }

    @Test
    void getUsersMeDashboardReturnsDerivedProfileMetrics() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(get("/users/me/dashboard")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.clothing_item_count").value(0))
            .andExpect(jsonPath("$.data.outfit_count").value(0))
            .andExpect(jsonPath("$.data.post_count").value(0))
            .andExpect(jsonPath("$.data.marketplace_item_count").value(0))
            .andExpect(jsonPath("$.data.received_like_count").value(0))
            .andExpect(jsonPath("$.data.preferred_brand").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.data.preferred_color").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.data.today_outfit_title").value(Matchers.nullValue()));
    }

    @Test
    void getUserSuggestionsReturnsPublicActiveAuthorsAndExcludesSelfPrivateAndBlockedUsers() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID popularAuthorId = UUID.randomUUID();
        UUID activeAuthorId = UUID.randomUUID();
        UUID privateAuthorId = UUID.randomUUID();
        UUID blockedAuthorId = UUID.randomUUID();
        UUID likerOneId = UUID.randomUUID();
        UUID likerTwoId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(popularAuthorId);
        insertUser(activeAuthorId);
        insertUser(privateAuthorId);
        insertUser(blockedAuthorId);
        insertUser(likerOneId);
        insertUser(likerTwoId);
        jdbcTemplate.update("UPDATE users SET account_visibility = 'private' WHERE id = ?", privateAuthorId);

        UUID popularPostId = insertPost(popularAuthorId, "public", "active", Instant.parse("2025-01-02T00:00:00Z"));
        insertPost(popularAuthorId, "public", "active", Instant.parse("2025-01-03T00:00:00Z"));
        insertPost(activeAuthorId, "public", "active", Instant.parse("2025-01-04T00:00:00Z"));
        insertPost(viewerId, "public", "active", Instant.parse("2025-01-05T00:00:00Z"));
        insertPost(privateAuthorId, "public", "active", Instant.parse("2025-01-06T00:00:00Z"));
        insertPost(blockedAuthorId, "public", "active", Instant.parse("2025-01-07T00:00:00Z"));
        insertPost(activeAuthorId, "private", "active", Instant.parse("2025-01-08T00:00:00Z"));
        insertPost(activeAuthorId, "public", "deleted", Instant.parse("2025-01-09T00:00:00Z"));
        insertPostLike(popularPostId, likerOneId);
        insertPostLike(popularPostId, likerTwoId);
        insertUserBlock(viewerId, blockedAuthorId);

        mockMvc.perform(get("/users/suggestions")
                .header("Authorization", bearerToken(viewerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(popularAuthorId.toString()))
            .andExpect(jsonPath("$.items[0].public_post_count").value(2))
            .andExpect(jsonPath("$.items[0].received_like_count").value(2))
            .andExpect(jsonPath("$.items[1].id").value(activeAuthorId.toString()))
            .andExpect(jsonPath("$.items[1].public_post_count").value(1))
            .andExpect(jsonPath("$.items[1].received_like_count").value(0))
            .andExpect(jsonPath("$.pagination.total_items").value(2));
    }

    @Test
    void patchUsersMeUpdatesValidMutableFields() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "display_name": "Updated Profile",
                      "account_visibility": "private",
                      "gender": "other",
                      "age_group": "thirties",
                      "height_cm": 182,
                      "weight_kg": 78
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.display_name").value("Updated Profile"))
            .andExpect(jsonPath("$.data.account_visibility").value("private"))
            .andExpect(jsonPath("$.data.profile_image_url").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.data.gender").value("other"))
            .andExpect(jsonPath("$.data.age_group").value("thirties"))
            .andExpect(jsonPath("$.data.height_cm").value(182))
            .andExpect(jsonPath("$.data.weight_kg").value(78));
    }

    @Test
    void publicProfileRejectsPrivateAccountForOtherUsers() throws Exception {
        UUID ownerId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        insertUser(ownerId);
        insertUser(viewerId);

        jdbcTemplate.update(
            "UPDATE users SET account_visibility = 'private' WHERE id = ?",
            ownerId
        );

        mockMvc.perform(get("/users/{userId}/public-profile", ownerId)
                .header("Authorization", bearerToken(ownerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(ownerId.toString()));

        mockMvc.perform(get("/users/{userId}/public-profile", ownerId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("USER_PROFILE_PRIVATE"));
    }

    @Test
    void blockAndUnblockUserAreIdempotentAndHidePublicProfile() throws Exception {
        UUID viewerId = UUID.randomUUID();
        UUID blockedUserId = UUID.randomUUID();
        insertUser(viewerId);
        insertUser(blockedUserId);

        mockMvc.perform(post("/users/me/blocks/{blockedUserId}", blockedUserId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.blocked_user_id").value(blockedUserId.toString()))
            .andExpect(jsonPath("$.data.blocked").value(true));

        mockMvc.perform(post("/users/me/blocks/{blockedUserId}", blockedUserId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.blocked").value(true));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_blocks", Integer.class)).isEqualTo(1);

        mockMvc.perform(get("/users/{userId}/public-profile", blockedUserId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("USER_PROFILE_PRIVATE"));

        mockMvc.perform(delete("/users/me/blocks/{blockedUserId}", blockedUserId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.blocked").value(false));

        mockMvc.perform(get("/users/{userId}/public-profile", blockedUserId)
                .header("Authorization", bearerToken(viewerId)))
            .andExpect(status().isOk());
    }

    @Test
    void blockUserRejectsSelfTarget() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(post("/users/me/blocks/{blockedUserId}", userId)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("USER_BLOCK_SELF_FORBIDDEN"));
    }

    @Test
    void patchUsersMeClearsNullableFields() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        jdbcTemplate.update(
            """
            UPDATE users
            SET profile_image_url = ?, height_cm = ?, weight_kg = ?, updated_at = ?
            WHERE id = ?
            """,
            "https://cdn.wearhouse.app/profiles/original.png",
            175,
            68,
            java.sql.Timestamp.from(Instant.parse("2025-01-02T00:00:00Z")),
            userId
        );

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "profile_image_url": null,
                      "height_cm": null,
                      "weight_kg": null
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.profile_image_url").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.data.height_cm").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.data.weight_kg").value(Matchers.nullValue()));

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(savedUser.getProfileImageUrl()).isNull();
        assertThat(savedUser.getHeightCm()).isNull();
        assertThat(savedUser.getWeightKg()).isNull();
    }

    @Test
    void patchUsersMeRejectsImmutableFieldAttempts() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "email": "hijack@example.com"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void patchUsersMeRejectsInvalidRangesProfileImageUrlAndEnums() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "profile_image_url": "https://cdn.wearhouse.app/profiles/u1.png"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "profile_image_url": "data:image/png;base64,AAAA"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "height_cm": 149
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "weight_kg": 29
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/users/me")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "gender": "invalid"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void usersMeRejectsMissingMalformedAndExpiredTokensWithCanonicalMapping() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(get("/users/me"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_UNAUTHORIZED"));

        mockMvc.perform(get("/users/me")
                .header("Authorization", "Basic abc123"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_TOKEN_INVALID"));

        mockMvc.perform(get("/users/me")
                .header("Authorization", expiredBearerToken(userId)))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_TOKEN_EXPIRED"));
    }

    @Test
    void postUsersMePaymentPinSetsInitialPinWithoutCurrentPin() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(post("/users/me/payment-pin")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "payment_pin": "123456"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(userId.toString()))
            .andExpect(jsonPath("$.data.payment_pin").doesNotExist());

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(new BCryptPasswordEncoder().matches("123456", savedUser.getPaymentPin())).isTrue();
    }

    @Test
    void getUsersMePaymentPinStatusReturnsConfiguredFalseWithoutSensitiveData() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        mockMvc.perform(get("/users/me/payment-pin/status")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.configured").value(false))
            .andExpect(jsonPath("$.data.payment_pin").doesNotExist())
            .andExpect(jsonPath("$.data.payment_pin_hash").doesNotExist());
    }

    @Test
    void getUsersMePaymentPinStatusReturnsConfiguredTrueWithoutSensitiveData() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        setStoredPaymentPin(userId, "123456");

        mockMvc.perform(get("/users/me/payment-pin/status")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.configured").value(true))
            .andExpect(jsonPath("$.data.payment_pin").doesNotExist())
            .andExpect(jsonPath("$.data.payment_pin_hash").doesNotExist());
    }

    @Test
    void postUsersMePaymentPinRejectsExistingPinUpdateWithoutCurrentPin() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        setStoredPaymentPin(userId, "123456");
        String previousHash = userRepository.findById(userId).orElseThrow().getPaymentPin();

        mockMvc.perform(post("/users/me/payment-pin")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "payment_pin": "654321"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_PIN_INVALID"));

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(savedUser.getPaymentPin()).isEqualTo(previousHash);
    }

    @Test
    void postUsersMePaymentPinRejectsExistingPinUpdateWithWrongCurrentPin() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        setStoredPaymentPin(userId, "123456");
        String previousHash = userRepository.findById(userId).orElseThrow().getPaymentPin();

        mockMvc.perform(post("/users/me/payment-pin")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "current_payment_pin": "111111",
                      "payment_pin": "654321"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_PIN_INVALID"));

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(savedUser.getPaymentPin()).isEqualTo(previousHash);
    }

    @Test
    void postUsersMePaymentPinUpdatesExistingPinWithCurrentPin() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);
        setStoredPaymentPin(userId, "123456");

        mockMvc.perform(post("/users/me/payment-pin")
                .header("Authorization", bearerToken(userId))
                .contentType("application/json")
                .content("""
                    {
                      "current_payment_pin": "123456",
                      "payment_pin": "654321"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(userId.toString()))
            .andExpect(jsonPath("$.data.payment_pin").doesNotExist());

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
        assertThat(passwordEncoder.matches("123456", savedUser.getPaymentPin())).isFalse();
        assertThat(passwordEncoder.matches("654321", savedUser.getPaymentPin())).isTrue();
    }

    @Test
    void postUsersMeProfileImageUpdatesProfileImageAndPersistsMediaAsset() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile file = new MockMultipartFile(
            "file",
            "avatar.jpg",
            "image/jpeg",
            jpegBytes()
        );

        mockMvc.perform(multipart("/users/me/profile-image")
                .file(file)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(userId.toString()))
            .andExpect(jsonPath("$.data.profile_image_url").value(org.hamcrest.Matchers.startsWith("s3://wearhouse-storage/media/profile/")));

        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(savedUser.getProfileImageUrl()).startsWith("s3://wearhouse-storage/media/profile/");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM media_assets", Integer.class)).isEqualTo(1);
    }

    @Test
    void postUsersMeProfileImageRejectsUnsupportedMimeType() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile file = new MockMultipartFile(
            "file",
            "avatar.txt",
            "text/plain",
            "not-an-image".getBytes()
        );

        mockMvc.perform(multipart("/users/me/profile-image")
                .file(file)
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MEDIA_INVALID_TYPE"));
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

    private void setStoredPaymentPin(UUID userId, String paymentPin) {
        jdbcTemplate.update(
            "UPDATE users SET payment_pin = ?, pin_fail_count = 0, locked_until = NULL WHERE id = ?",
            JwtTestTokenFactory.createPasswordHash(paymentPin),
            userId
        );
    }

    private UUID insertPost(UUID authorUserId, String visibility, String status, Instant createdAt) {
        UUID postId = UUID.randomUUID();
        jdbcTemplate.update(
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
            """,
            postId,
            authorUserId,
            "Suggested post",
            "Suggested post content",
            null,
            null,
            null,
            visibility,
            java.sql.Timestamp.from(createdAt),
            java.sql.Timestamp.from(createdAt),
            status
        );
        return postId;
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

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }

    private String expiredBearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createExpiredToken(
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

    private String stableProfileImageUrl(MediaStorageNamespace namespace, UUID mediaAssetId) {
        return "s3://wearhouse-storage/media/" + namespace.pathSegment() + "/2026/06/02/" + mediaAssetId + ".jpg";
    }

    private String signedUrl(UUID mediaAssetId, String suffix) {
        return "https://media.warehouse.app/media/" + mediaAssetId
            + ".jpg?signature=" + suffix
            + "&expires_at=2025-01-15T10:40:00Z";
    }
}
