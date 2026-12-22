package com.wearhouse.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpRequestMethodNotSupportedException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void mapsDataIntegrityViolationToConflict() {
        ResponseEntity<ApiErrorResponse> response = handler.handleDataIntegrityConflict(
            new DataIntegrityViolationException("unique constraint violated")
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().error().code()).isEqualTo("INVALID_PAYMENT_STATUS");
    }

    @Test
    void mapsOptimisticLockingFailureToConflict() {
        ResponseEntity<ApiErrorResponse> response = handler.handleOptimisticLockingConflict(
            new ObjectOptimisticLockingFailureException(
                "optimistic lock failed",
                new Object(),
                new RuntimeException("conflict")
            )
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().error().code()).isEqualTo("CONCURRENCY_CONFLICT");
    }

    @Test
    void mapsUnsupportedHttpMethodToMethodNotAllowed() {
        ResponseEntity<ApiErrorResponse> response = handler.handleMethodNotSupported(
            new HttpRequestMethodNotSupportedException("GET", List.of("POST"))
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().error().code()).isEqualTo("INVALID_REQUEST");
    }
}
