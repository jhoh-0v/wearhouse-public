package modules.user.dto;

import java.util.UUID;

public record PublicUserProfileResponseData(
    UUID id,
    String displayName,
    String profileImageUrl
) {
}
