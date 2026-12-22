package modules.user.controller;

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
import java.util.UUID;
import modules.community.support.JwtTestTokenFactory;
import modules.support.PostgresTestContainerSupport;
import modules.user.entity.UserEntity;
import modules.user.repository.UserRepository;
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
class AuthControllerIntegrationTest {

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
    private UserRepository userRepository;

    @Autowired
    private JwtProperties jwtProperties;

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
    }

    @Test
    void signupCreatesUserWithDefaultsAndHiddenPasswordHash() throws Exception {
        MvcResult mvcResult = mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "signup@example.com",
                      "password": "Password123",
                      "username": "signup_user",
                      "display_name": "Signup User"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user.email").value("signup@example.com"))
            .andExpect(jsonPath("$.data.user.username").value("signup_user"))
            .andExpect(jsonPath("$.data.user.display_name").value("Signup User"))
            .andExpect(jsonPath("$.data.user.profile_image_url").value(org.hamcrest.Matchers.nullValue()))
            .andExpect(jsonPath("$.data.user.gender").value("prefer_not_to_say"))
            .andExpect(jsonPath("$.data.user.age_group").value("twenties"))
            .andExpect(jsonPath("$.data.user.height_cm").value(org.hamcrest.Matchers.nullValue()))
            .andExpect(jsonPath("$.data.user.weight_kg").value(org.hamcrest.Matchers.nullValue()))
            .andExpect(jsonPath("$.data.user.password_hash").doesNotExist())
            .andReturn();

        JsonNode response = objectMapper.readTree(mvcResult.getResponse().getContentAsString());
        UUID userId = UUID.fromString(response.path("data").path("user").path("id").asText());
        UserEntity savedUser = userRepository.findById(userId).orElseThrow();
        assertThat(savedUser.getPasswordHash()).isNotBlank();
        assertThat(savedUser.getPasswordHash()).isNotEqualTo("Password123");
    }

    @Test
    void signupRejectsDuplicateEmail() throws Exception {
        insertUser(UUID.randomUUID(), "duplicate@example.com", "existing_user");

        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "duplicate@example.com",
                      "password": "Password123",
                      "username": "new_user",
                      "display_name": "New User"
                    }
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("USER_EMAIL_ALREADY_EXISTS"));
    }

    @Test
    void signupRejectsDuplicateUsername() throws Exception {
        insertUser(UUID.randomUUID(), "existing@example.com", "duplicate_user");

        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "another@example.com",
                      "password": "Password123",
                      "username": "duplicate_user",
                      "display_name": "Another User"
                    }
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("USER_USERNAME_ALREADY_EXISTS"));
    }

    @Test
    void signupRejectsInvalidPassword() throws Exception {
        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "weak@example.com",
                      "password": "weak",
                      "username": "weak_user",
                      "display_name": "Weak User"
                    }
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void loginRejectsUnsupportedHttpMethod() throws Exception {
        mockMvc.perform(get("/auth/login"))
            .andExpect(status().isMethodNotAllowed())
            .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void loginReturnsTokensAndHiddenPasswordHash() throws Exception {
        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "login@example.com",
                      "password": "Password123",
                      "username": "login_user",
                      "display_name": "Login User"
                    }
                    """))
            .andExpect(status().isOk());

        mockMvc.perform(post("/auth/login")
                .contentType("application/json")
                .content("""
                    {
                      "email": "login@example.com",
                      "password": "Password123"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.access_token").isString())
            .andExpect(jsonPath("$.data.refresh_token").isString())
            .andExpect(jsonPath("$.data.user.email").value("login@example.com"))
            .andExpect(jsonPath("$.data.user.password_hash").doesNotExist());
    }

    @Test
    void loginRejectsInvalidCredentials() throws Exception {
        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "invalid-login@example.com",
                      "password": "Password123",
                      "username": "invalid_login_user",
                      "display_name": "Login User"
                    }
                    """))
            .andExpect(status().isOk());

        mockMvc.perform(post("/auth/login")
                .contentType("application/json")
                .content("""
                    {
                      "email": "invalid-login@example.com",
                      "password": "WrongPassword1"
                    }
                    """))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_INVALID_CREDENTIALS"));
    }

    @Test
    void refreshReturnsNewAccessTokenOnly() throws Exception {
        mockMvc.perform(post("/auth/signup")
                .contentType("application/json")
                .content("""
                    {
                      "email": "refresh@example.com",
                      "password": "Password123",
                      "username": "refresh_user",
                      "display_name": "Refresh User"
                    }
                    """))
            .andExpect(status().isOk());

        MvcResult loginResult = mockMvc.perform(post("/auth/login")
                .contentType("application/json")
                .content("""
                    {
                      "email": "refresh@example.com",
                      "password": "Password123"
                    }
                    """))
            .andExpect(status().isOk())
            .andReturn();

        String refreshToken = objectMapper.readTree(loginResult.getResponse().getContentAsString())
            .path("data")
            .path("refresh_token")
            .asText();

        mockMvc.perform(post("/auth/refresh")
                .contentType("application/json")
                .content("""
                    {
                      "refresh_token": "%s"
                    }
                    """.formatted(refreshToken)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.access_token").isString())
            .andExpect(jsonPath("$.data.refresh_token").doesNotExist())
            .andExpect(jsonPath("$.data.password_hash").doesNotExist());
    }

    @Test
    void refreshRejectsInvalidAndExpiredTokens() throws Exception {
        UUID userId = UUID.randomUUID();
        insertUser(userId, "refresh-invalid@example.com", "refresh_invalid_user");

        mockMvc.perform(post("/auth/refresh")
                .contentType("application/json")
                .content("""
                    {
                      "refresh_token": "not-a-valid-token"
                    }
                    """))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_REFRESH_TOKEN_INVALID"));

        mockMvc.perform(post("/auth/refresh")
                .contentType("application/json")
                .content("""
                    {
                      "refresh_token": "%s"
                    }
                    """.formatted(JwtTestTokenFactory.createExpiredRefreshToken(
                        userId,
                        jwtProperties.getJwtSecret(),
                        jwtProperties.getIssuer()
                    ))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_REFRESH_TOKEN_INVALID"));
    }

    private void insertUser(UUID userId, String email, String username) {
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
            email,
            username,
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
}
