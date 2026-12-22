package modules.user.service;

import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.JwtTokenService;
import io.jsonwebtoken.JwtException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import modules.user.dto.AuthUserData;
import modules.user.dto.LoginRequest;
import modules.user.dto.LoginResponseData;
import modules.user.dto.RefreshRequest;
import modules.user.dto.RefreshResponseData;
import modules.user.dto.SignupRequest;
import modules.user.dto.SignupResponseData;
import modules.user.dto.UserResponseData;
import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserAgeGroup;
import modules.user.entity.UserEntity;
import modules.user.entity.UserGender;
import modules.user.mapper.UserMapper;
import modules.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final JwtTokenService jwtTokenService;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    public AuthService(
        UserRepository userRepository,
        UserMapper userMapper,
        JwtTokenService jwtTokenService
    ) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.jwtTokenService = jwtTokenService;
    }

    public SignupResponseData signup(SignupRequest request) {
        validateSignupRequest(request);
        validateUniqueness(request.getEmail(), request.getUsername());

        Instant now = Instant.now();
        UserEntity user = new UserEntity();
        user.setId(UUID.randomUUID());
        user.setEmail(request.getEmail());
        user.setUsername(request.getUsername());
        user.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        user.setDisplayName(request.getDisplayName());
        user.setProfileImageUrl(null);
        user.setAccountVisibility(UserAccountVisibility.PUBLIC);
        user.setGender(UserGender.prefer_not_to_say);
        user.setAgeGroup(UserAgeGroup.twenties);
        user.setHeightCm(null);
        user.setWeightKg(null);
        user.setVirtualBalance(BigDecimal.ZERO);
        user.setPaymentPin(null);
        user.setCreatedAt(now);
        user.setUpdatedAt(now);

        UserResponseData responseUser = userMapper.toResponse(userRepository.save(user));
        return new SignupResponseData(responseUser);
    }

    public LoginResponseData login(LoginRequest request) {
        String identifier = resolveLoginIdentifier(request);
        UserEntity user = findUserByLoginIdentifier(identifier)
            .orElseThrow(this::invalidCredentials);

        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw invalidCredentials();
        }

        return new LoginResponseData(
            jwtTokenService.createAccessToken(user.getId()),
            jwtTokenService.createRefreshToken(user.getId()),
            toAuthUserData(user)
        );
    }

    private String resolveLoginIdentifier(LoginRequest request) {
        if (request == null || !hasText(request.getPassword())) {
            throw invalidCredentials();
        }

        if (hasText(request.getIdentifier())) {
            return request.getIdentifier().trim();
        }

        if (hasText(request.getEmail())) {
            return request.getEmail().trim();
        }

        throw invalidCredentials();
    }

    private java.util.Optional<UserEntity> findUserByLoginIdentifier(String identifier) {
        if (identifier.contains("@")) {
            return userRepository.findByEmail(identifier);
        }

        return userRepository.findByUsername(identifier);
    }

    public RefreshResponseData refresh(RefreshRequest request) {
        UUID userId;
        try {
            userId = jwtTokenService.resolveRefreshUserId(request.getRefreshToken());
        } catch (IllegalArgumentException | JwtException exception) {
            throw invalidRefreshToken();
        }

        if (!userRepository.existsById(userId)) {
            throw invalidRefreshToken();
        }

        return new RefreshResponseData(jwtTokenService.createAccessToken(userId));
    }

    private void validateSignupRequest(SignupRequest request) {
        String password = request.getPassword();
        if (password.length() < 8
            || password.length() > 72
            || !containsLetter(password)
            || !containsDigit(password)
            || password.equals(request.getEmail())
            || password.equals(request.getUsername())) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private void validateUniqueness(String email, String username) {
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(
                "USER_EMAIL_ALREADY_EXISTS",
                "Email address already registered.",
                HttpStatus.CONFLICT
            );
        }

        if (userRepository.existsByUsername(username)) {
            throw new ApiException(
                "USER_USERNAME_ALREADY_EXISTS",
                "Username already taken.",
                HttpStatus.CONFLICT
            );
        }
    }

    private boolean containsLetter(String value) {
        return value.chars().anyMatch(Character::isLetter);
    }

    private boolean containsDigit(String value) {
        return value.chars().anyMatch(Character::isDigit);
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private ApiException invalidCredentials() {
        return new ApiException(
            "AUTH_INVALID_CREDENTIALS",
            "Identifier or password is incorrect.",
            HttpStatus.UNAUTHORIZED
        );
    }

    private ApiException invalidRefreshToken() {
        return new ApiException(
            "AUTH_REFRESH_TOKEN_INVALID",
            "Refresh token is invalid.",
            HttpStatus.UNAUTHORIZED
        );
    }

    private AuthUserData toAuthUserData(UserEntity user) {
        return new AuthUserData(
            user.getId(),
            user.getEmail(),
            user.getUsername(),
            user.getDisplayName()
        );
    }
}
