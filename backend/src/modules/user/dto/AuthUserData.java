package modules.user.dto;

import java.util.UUID;

public record AuthUserData(
    UUID id,
    String email,
    String username,
    String displayName
) {
}
