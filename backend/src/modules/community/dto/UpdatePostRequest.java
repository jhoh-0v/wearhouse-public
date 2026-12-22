package modules.community.dto;

import java.util.List;
import java.util.UUID;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;

public class UpdatePostRequest {

    private String title;
    private String content;
    private UUID outfitId;
    private List<UUID> clothingItemIds;
    private List<UUID> mediaAssetIds;
    private List<String> hashtags;
    private PostVisibility visibility;
    private PostStatus status;

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public UUID getOutfitId() {
        return outfitId;
    }

    public void setOutfitId(UUID outfitId) {
        this.outfitId = outfitId;
    }

    public List<UUID> getClothingItemIds() {
        return clothingItemIds;
    }

    public void setClothingItemIds(List<UUID> clothingItemIds) {
        this.clothingItemIds = clothingItemIds;
    }

    public List<UUID> getMediaAssetIds() {
        return mediaAssetIds;
    }

    public void setMediaAssetIds(List<UUID> mediaAssetIds) {
        this.mediaAssetIds = mediaAssetIds;
    }

    public List<String> getHashtags() {
        return hashtags;
    }

    public void setHashtags(List<String> hashtags) {
        this.hashtags = hashtags;
    }

    public PostVisibility getVisibility() {
        return visibility;
    }

    public void setVisibility(PostVisibility visibility) {
        this.visibility = visibility;
    }

    public PostStatus getStatus() {
        return status;
    }

    public void setStatus(PostStatus status) {
        this.status = status;
    }
}
