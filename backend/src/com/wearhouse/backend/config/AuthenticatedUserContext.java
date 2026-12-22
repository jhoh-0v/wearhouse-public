package com.wearhouse.backend.config;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;

public final class AuthenticatedUserContext {

    public static final String REQUEST_ATTRIBUTE = "authenticatedUserId";

    private AuthenticatedUserContext() {
    }

    public static UUID requireUserId(HttpServletRequest request) {
        Object value = request.getAttribute(REQUEST_ATTRIBUTE);
        if (value instanceof UUID userId) {
            return userId;
        }

        throw new ApiException(
            "AUTH_UNAUTHORIZED",
            "Authentication required for this endpoint.",
            HttpStatus.UNAUTHORIZED
        );
    }
}
