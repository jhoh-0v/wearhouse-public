package com.wearhouse.backend.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Service;

@Service
public class JwtTokenService {

    private static final String TOKEN_TYPE_CLAIM = "token_type";
    private static final String ACCESS_TOKEN_TYPE = "access";
    private static final String REFRESH_TOKEN_TYPE = "refresh";
    private static final long ACCESS_TOKEN_LIFETIME_SECONDS = 3600;
    private static final long REFRESH_TOKEN_LIFETIME_DAYS = 30;

    private final JwtProperties jwtProperties;

    public JwtTokenService(JwtProperties jwtProperties) {
        this.jwtProperties = jwtProperties;
    }

    public UUID resolveAuthenticatedUserId(String token) {
        return UUID.fromString(parseClaims(token, ACCESS_TOKEN_TYPE).getSubject());
    }

    public UUID resolveRefreshUserId(String token) throws JwtException {
        return UUID.fromString(parseClaims(token, REFRESH_TOKEN_TYPE).getSubject());
    }

    public String createAccessToken(UUID userId) {
        return createToken(userId, ACCESS_TOKEN_TYPE, Instant.now().plusSeconds(ACCESS_TOKEN_LIFETIME_SECONDS));
    }

    public String createRefreshToken(UUID userId) {
        return createToken(userId, REFRESH_TOKEN_TYPE, Instant.now().plus(REFRESH_TOKEN_LIFETIME_DAYS, ChronoUnit.DAYS));
    }

    private Claims parseClaims(String token, String requiredTokenType) {
        return Jwts.parser()
            .verifyWith(getSigningKey())
            .requireIssuer(jwtProperties.getIssuer())
            .require(TOKEN_TYPE_CLAIM, requiredTokenType)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    private String createToken(UUID userId, String tokenType, Instant expiration) {
        Instant now = Instant.now();

        return Jwts.builder()
            .issuer(jwtProperties.getIssuer())
            .subject(userId.toString())
            .claim(TOKEN_TYPE_CLAIM, tokenType)
            .issuedAt(Date.from(now))
            .expiration(Date.from(expiration))
            .signWith(getSigningKey())
            .compact();
    }

    private SecretKey getSigningKey() {
        return Keys.hmacShaKeyFor(jwtProperties.getJwtSecret().getBytes(StandardCharsets.UTF_8));
    }
}
