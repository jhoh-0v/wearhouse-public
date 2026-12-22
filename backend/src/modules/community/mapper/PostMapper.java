package modules.community.mapper;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import modules.community.dto.CreatePostRequest;
import modules.community.dto.PostResponseData;
import modules.community.dto.UpdatePostRequest;
import modules.community.entity.PostEntity;
import modules.community.entity.PostStatus;
import org.springframework.stereotype.Component;

@Component
public class PostMapper {

    public PostEntity toNewEntity(UUID authenticatedUserId, CreatePostRequest request, Instant now) {
        PostEntity entity = new PostEntity();
        entity.setId(UUID.randomUUID());
        entity.setAuthorUserId(authenticatedUserId);
        entity.setTitle(request.getTitle());
        entity.setContent(request.getContent());
        entity.setOutfitId(request.getOutfitId());
        entity.setClothingItemIds(toArray(request.getClothingItemIds()));
        entity.setMediaAssetIds(toArray(request.getMediaAssetIds()));
        entity.setHashtags(toStringArray(request.getHashtags()));
        entity.setVisibility(request.getVisibility());
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        entity.setStatus(PostStatus.ACTIVE);
        return entity;
    }

    public PostResponseData toResponse(PostEntity entity) {
        return toResponse(entity, 0, 0, false, 0, false);
    }

    public PostResponseData toResponse(
        PostEntity entity,
        long commentCount,
        long likeCount,
        boolean likedByMe,
        long bookmarkCount,
        boolean bookmarkedByMe
    ) {
        return new PostResponseData(
            entity.getId(),
            entity.getAuthorUserId(),
            entity.getTitle(),
            entity.getContent(),
            entity.getOutfitId(),
            toList(entity.getClothingItemIds()),
            toList(entity.getMediaAssetIds()),
            toStringList(entity.getHashtags()),
            entity.getVisibility(),
            entity.getCreatedAt(),
            entity.getUpdatedAt(),
            entity.getStatus(),
            commentCount,
            likeCount,
            likedByMe,
            bookmarkCount,
            bookmarkedByMe
        );
    }

    public void applyUpdates(PostEntity entity, UpdatePostRequest request, Instant now) {
        if (request.getTitle() != null) {
            entity.setTitle(request.getTitle());
        }
        if (request.getContent() != null) {
            entity.setContent(request.getContent());
        }
        if (request.getOutfitId() != null) {
            entity.setOutfitId(request.getOutfitId());
        }
        if (request.getClothingItemIds() != null) {
            entity.setClothingItemIds(toArray(request.getClothingItemIds()));
        }
        if (request.getMediaAssetIds() != null) {
            entity.setMediaAssetIds(toArray(request.getMediaAssetIds()));
        }
        if (request.getHashtags() != null) {
            entity.setHashtags(toStringArray(request.getHashtags()));
        }
        if (request.getVisibility() != null) {
            entity.setVisibility(request.getVisibility());
        }
        if (request.getStatus() != null) {
            entity.setStatus(request.getStatus());
        }
        entity.setUpdatedAt(now);
    }

    private UUID[] toArray(List<UUID> values) {
        return values == null ? null : values.toArray(UUID[]::new);
    }

    private String[] toStringArray(List<String> values) {
        return values == null ? new String[] {} : values.toArray(String[]::new);
    }

    private List<UUID> toList(UUID[] values) {
        return values == null ? null : Arrays.asList(values);
    }

    private List<String> toStringList(String[] values) {
        return values == null ? List.of() : Arrays.asList(values);
    }
}
