package modules.user.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserAgeGroup;
import modules.user.entity.UserGender;

public record UserResponseData(
    UUID id,
    String email,
    String username,
    String displayName,
    String profileImageUrl,
    UserAccountVisibility accountVisibility,
    UserGender gender,
    UserAgeGroup ageGroup,
    Integer heightCm,
    Integer weightKg,
    BigDecimal virtualBalance,
    Instant createdAt,
    Instant updatedAt
) {
}
