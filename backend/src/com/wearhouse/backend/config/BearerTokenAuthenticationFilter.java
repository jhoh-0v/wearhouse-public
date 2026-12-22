package com.wearhouse.backend.config;

import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;
import com.fasterxml.jackson.databind.ObjectMapper;

@Component
public class BearerTokenAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";
    private static final UrlPathHelper URL_PATH_HELPER = new UrlPathHelper();

    private final JwtTokenService jwtTokenService;
    private final ObjectMapper objectMapper;

    public BearerTokenAuthenticationFilter(JwtTokenService jwtTokenService, ObjectMapper objectMapper) {
        this.jwtTokenService = jwtTokenService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = URL_PATH_HELPER.getPathWithinApplication(request);
        if (path.startsWith("/media/local/")) {
            return true;
        }

        return !(path.startsWith("/posts")
            || path.startsWith("/chat")
            || path.startsWith("/outfits")
            || path.startsWith("/marketplace")
            || path.startsWith("/closet")
            || path.startsWith("/payment")
            || path.startsWith("/recommendations")
            || path.startsWith("/media")
            || path.startsWith("/virtual-tryon")
            || path.startsWith("/weather")
            || path.startsWith("/users"));
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String authorizationHeader = request.getHeader("Authorization");
        if (authorizationHeader == null) {
            writeAuthErrorResponse(
                response,
                HttpServletResponse.SC_UNAUTHORIZED,
                "AUTH_UNAUTHORIZED",
                "Authentication required for this endpoint."
            );
            return;
        }

        if (!authorizationHeader.startsWith(BEARER_PREFIX)) {
            writeAuthErrorResponse(
                response,
                HttpServletResponse.SC_UNAUTHORIZED,
                "AUTH_TOKEN_INVALID",
                "Access token is invalid."
            );
            return;
        }

        String token = authorizationHeader.substring(BEARER_PREFIX.length()).trim();
        try {
            UUID authenticatedUserId = jwtTokenService.resolveAuthenticatedUserId(token);
            request.setAttribute(AuthenticatedUserContext.REQUEST_ATTRIBUTE, authenticatedUserId);
            filterChain.doFilter(request, response);
        } catch (ExpiredJwtException ex) {
            writeAuthErrorResponse(
                response,
                HttpServletResponse.SC_UNAUTHORIZED,
                "AUTH_TOKEN_EXPIRED",
                "Access token has expired."
            );
        } catch (IllegalArgumentException | JwtException ex) {
            writeAuthErrorResponse(
                response,
                HttpServletResponse.SC_UNAUTHORIZED,
                "AUTH_TOKEN_INVALID",
                "Access token is invalid."
            );
        }
    }

    private void writeAuthErrorResponse(
        HttpServletResponse response,
        int httpStatus,
        String errorCode,
        String message
    ) throws IOException {
        response.setStatus(httpStatus);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(
            response.getWriter(),
            new ApiErrorResponse(
                new ApiErrorResponse.ApiError(
                    errorCode,
                    message
                )
            )
        );
    }
}
