package modules.community.dto;

import java.util.UUID;

public record PostLikeResponseData(
    UUID postId,
    long likeCount,
    boolean likedByMe
) {
}
