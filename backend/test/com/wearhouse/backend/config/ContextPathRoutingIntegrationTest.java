package com.wearhouse.backend.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wearhouse.backend.WearHouseBackendApplication;
import modules.support.PostgresTestContainerSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(
    classes = WearHouseBackendApplication.class,
    properties = "server.servlet.context-path=/api"
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ContextPathRoutingIntegrationTest {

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
    void unmappedApiRouteReturnsCanonicalNotFound() throws Exception {
        mockMvc.perform(get("/api/does-not-exist").contextPath("/api"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void protectedApiRouteWithoutAuthReturnsCanonicalUnauthorized() throws Exception {
        mockMvc.perform(get("/api/users/me").contextPath("/api"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("AUTH_UNAUTHORIZED"));
    }

    @Test
    void mappedApiRouteStillWorksUnderApiContextPath() throws Exception {
        mockMvc.perform(post("/api/auth/signup")
                .contextPath("/api")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "email": "context-path@example.com",
                      "password": "Password123",
                      "username": "context_path_user",
                      "display_name": "Context Path User"
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.user.email").value("context-path@example.com"))
            .andExpect(jsonPath("$.data.user.username").value("context_path_user"));
    }
}
