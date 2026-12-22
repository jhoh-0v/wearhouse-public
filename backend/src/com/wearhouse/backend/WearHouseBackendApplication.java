package com.wearhouse.backend;

import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication(scanBasePackages = {"com.wearhouse.backend", "modules"})
@EntityScan(basePackages = "modules")
@EnableJpaRepositories(basePackages = "modules")
public class WearHouseBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(WearHouseBackendApplication.class, args);
    }
}
