package modules.user.dto;

import java.util.UUID;

public record SuggestedUserResponseData(
    UUID id,
    String displayName,
    String profileImageUrl,
    long publicPostCount,
    long receivedLikeCount
) {
}
