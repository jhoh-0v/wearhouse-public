package modules.user.dto;

import java.util.UUID;

public record UserBlockResponseData(
    UUID blockedUserId,
    boolean blocked
) {
}
