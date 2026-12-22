package modules.community.dto;

import java.util.UUID;

public record PostBookmarkResponseData(
    UUID postId,
    long bookmarkCount,
    boolean bookmarkedByMe
) {
}
