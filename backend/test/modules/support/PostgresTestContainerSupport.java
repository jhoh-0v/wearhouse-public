package modules.support;

import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.containers.PostgreSQLContainer;

public final class PostgresTestContainerSupport {

    private PostgresTestContainerSupport() {
    }

    public static void registerProperties(
        DynamicPropertyRegistry registry,
        PostgreSQLContainer<?> postgres
    ) {
        if (!postgres.isRunning()) {
            postgres.start();
        }

        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }
}
