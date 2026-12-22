package modules.community.dto;

import java.util.UUID;

public record PostHideResponseData(
    UUID postId,
    boolean hiddenByMe
) {
}
