package modules.community.support;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

public final class JwtTestTokenFactory {

    private static final BCryptPasswordEncoder PASSWORD_ENCODER = new BCryptPasswordEncoder();

    private JwtTestTokenFactory() {
    }

    public static String createToken(UUID userId, String secret, String issuer) {
        return createToken(userId, secret, issuer, "access", Instant.now(), Instant.now().plusSeconds(3600));
    }

    public static String createExpiredToken(UUID userId, String secret, String issuer) {
        Instant now = Instant.now();
        return createToken(userId, secret, issuer, "access", now.minusSeconds(7200), now.minusSeconds(3600));
    }

    public static String createRefreshToken(UUID userId, String secret, String issuer) {
        return createToken(userId, secret, issuer, "refresh", Instant.now(), Instant.now().plusSeconds(30L * 24 * 3600));
    }

    public static String createExpiredRefreshToken(UUID userId, String secret, String issuer) {
        Instant now = Instant.now();
        return createToken(userId, secret, issuer, "refresh", now.minusSeconds(40L * 24 * 3600), now.minusSeconds(10));
    }

    public static String createPasswordHash(String rawPassword) {
        return PASSWORD_ENCODER.encode(rawPassword);
    }

    private static String createToken(
        UUID userId,
        String secret,
        String issuer,
        String tokenType,
        Instant issuedAt,
        Instant expiration
    ) {
        SecretKey signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));

        return Jwts.builder()
            .issuer(issuer)
            .subject(userId.toString())
            .claim("token_type", tokenType)
            .issuedAt(Date.from(issuedAt))
            .expiration(Date.from(expiration))
            .signWith(signingKey)
            .compact();
    }
}
