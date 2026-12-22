package modules.media.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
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
import java.time.Instant;
import java.util.UUID;
import javax.imageio.ImageIO;
import modules.community.support.JwtTestTokenFactory;
import modules.media.entity.MediaAssetEntity;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import modules.media.repository.MediaAssetRepository;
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
class MediaControllerIntegrationTest {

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
    private MediaAssetRepository mediaAssetRepository;

    @Autowired
    private JwtProperties jwtProperties;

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
                    "s3://wearhouse-storage/media/" + namespace.pathSegment() + "/2026/06/02/" + mediaAssetId + ".jpg",
                    signedUrl(mediaAssetId, "upload")
                );
            });
        given(mediaStorageClient.regenerateSignedUrl(anyString()))
            .willAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void uploadSuccessPersistsCanonicalMediaAsset() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile file = new MockMultipartFile(
            "file",
            "look.jpg",
            "image/jpeg",
            jpegBytes()
        );

        MvcResult mvcResult = mockMvc.perform(multipart("/media/upload")
                .file(file)
                .param("media_type", "image")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.owner_user_id").value(userId.toString()))
            .andExpect(jsonPath("$.data.media_type").value("image"))
            .andExpect(jsonPath("$.data.mime_type").value("image/jpeg"))
            .andExpect(jsonPath("$.data.status").value("active"))
            .andExpect(jsonPath("$.data.storage_url").isString())
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        UUID mediaAssetId = UUID.fromString(response.path("data").path("id").asText());

        MediaAssetEntity saved = mediaAssetRepository.findById(mediaAssetId).orElseThrow();
        assertThat(saved.getOwnerUserId()).isEqualTo(userId);
        assertThat(saved.getMediaType()).isEqualTo(MediaType.image);
        assertThat(saved.getMimeType()).isEqualTo("image/jpeg");
        assertThat(saved.getStatus()).isEqualTo(MediaStatus.active);
    }

    @Test
    void uploadRejectsUnsupportedMimeType() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        MockMultipartFile file = new MockMultipartFile(
            "file",
            "notes.txt",
            "text/plain",
            "not-an-image".getBytes()
        );

        mockMvc.perform(multipart("/media/upload")
                .file(file)
                .param("media_type", "image")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MEDIA_INVALID_TYPE"));
    }

    @Test
    void uploadRejectsOversizedFile() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId);

        byte[] oversized = new byte[(10 * 1024 * 1024) + 1];
        MockMultipartFile file = new MockMultipartFile(
            "file",
            "large.png",
            "image/png",
            oversized
        );

        mockMvc.perform(multipart("/media/upload")
                .file(file)
                .param("media_type", "image")
                .header("Authorization", bearerToken(userId)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void getMediaEnforcesOwnerOnlyDetailAccess() throws Exception {
        UUID ownerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerId);
        insertUser(otherUserId);

        MediaAssetEntity asset = persistMediaAsset(ownerId, Instant.parse("2025-01-03T10:30:00Z"));
        given(mediaStorageClient.regenerateSignedUrl(eq(asset.getStorageUrl())))
            .willReturn(signedUrl(asset.getId(), "detail"));

        mockMvc.perform(get("/media/{mediaAssetId}", asset.getId())
                .header("Authorization", bearerToken(ownerId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.id").value(asset.getId().toString()))
            .andExpect(jsonPath("$.data.owner_user_id").value(ownerId.toString()))
            .andExpect(jsonPath("$.data.storage_url").value(signedUrl(asset.getId(), "detail")));

        mockMvc.perform(get("/media/{mediaAssetId}", asset.getId())
                .header("Authorization", bearerToken(otherUserId)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("MEDIA_ACCESS_DENIED"));
    }

    @Test
    void getMediaListsOnlyAuthenticatedUserAssets() throws Exception {
        UUID ownerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        insertUser(ownerId);
        insertUser(otherUserId);

        MediaAssetEntity latest = persistMediaAsset(ownerId, Instant.parse("2025-01-03T10:30:00Z"));
        MediaAssetEntity second = persistMediaAsset(ownerId, Instant.parse("2025-01-02T10:30:00Z"));
        persistMediaAsset(otherUserId, Instant.parse("2025-01-01T10:30:00Z"));

        given(mediaStorageClient.regenerateSignedUrl(eq(latest.getStorageUrl())))
            .willReturn(signedUrl(latest.getId(), "list-latest"));
        given(mediaStorageClient.regenerateSignedUrl(eq(second.getStorageUrl())))
            .willReturn(signedUrl(second.getId(), "list-second"));

        MvcResult mvcResult = mockMvc.perform(get("/media")
                .header("Authorization", bearerToken(ownerId))
                .queryParam("page", "1")
                .queryParam("page_size", "20"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.total_items").value(2))
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        assertThat(response.path("items")).hasSize(2);
        assertThat(response.path("items").get(0).path("id").asText()).isEqualTo(latest.getId().toString());
        assertThat(response.path("items").get(1).path("id").asText()).isEqualTo(second.getId().toString());
    }

    @Test
    void getMediaAppliesCanonicalPaginationBehavior() throws Exception {
        UUID ownerId = UUID.randomUUID();
        insertUser(ownerId);

        persistMediaAsset(ownerId, Instant.parse("2025-01-03T10:30:00Z"));
        MediaAssetEntity second = persistMediaAsset(ownerId, Instant.parse("2025-01-02T10:30:00Z"));
        persistMediaAsset(ownerId, Instant.parse("2025-01-01T10:30:00Z"));

        given(mediaStorageClient.regenerateSignedUrl(eq(second.getStorageUrl())))
            .willReturn(signedUrl(second.getId(), "page-two"));

        mockMvc.perform(get("/media")
                .header("Authorization", bearerToken(ownerId))
                .queryParam("page", "2")
                .queryParam("page_size", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pagination.page").value(2))
            .andExpect(jsonPath("$.pagination.page_size").value(1))
            .andExpect(jsonPath("$.pagination.total_items").value(3))
            .andExpect(jsonPath("$.pagination.total_pages").value(3))
            .andExpect(jsonPath("$.items[0].id").value(second.getId().toString()));
    }

    private MediaAssetEntity persistMediaAsset(UUID ownerUserId, Instant createdAt) {
        MediaAssetEntity entity = new MediaAssetEntity();
        entity.setId(UUID.randomUUID());
        entity.setOwnerUserId(ownerUserId);
        entity.setMediaType(MediaType.image);
        entity.setStorageUrl(signedUrl(entity.getId(), "persisted"));
        entity.setMimeType("image/jpeg");
        entity.setWidth(1080);
        entity.setHeight(1080);
        entity.setCreatedAt(createdAt);
        entity.setStatus(MediaStatus.active);
        return mediaAssetRepository.save(entity);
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

    private String bearerToken(UUID userId) {
        return "Bearer " + JwtTestTokenFactory.createToken(
            userId,
            jwtProperties.getJwtSecret(),
            jwtProperties.getIssuer()
        );
    }

    private byte[] jpegBytes() throws Exception {
        BufferedImage image = new BufferedImage(2, 3, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.BLACK.getRGB());
        image.setRGB(1, 2, Color.WHITE.getRGB());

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
