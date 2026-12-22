package modules.community.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;

public record PostResponseData(
    UUID id,
    UUID authorUserId,
    String title,
    String content,
    UUID outfitId,
    List<UUID> clothingItemIds,
    List<UUID> mediaAssetIds,
    List<String> hashtags,
    PostVisibility visibility,
    Instant createdAt,
    Instant updatedAt,
    PostStatus status,
    long commentCount,
    long likeCount,
    boolean likedByMe,
    long bookmarkCount,
    boolean bookmarkedByMe
) {
}
