package modules.community.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "posts")
public class PostEntity {

    @Id
    private UUID id;

    @Column(name = "author_user_id", nullable = false)
    private UUID authorUserId;

    @Column(name = "title")
    private String title;

    @Column(name = "content", nullable = false)
    private String content;

    @Column(name = "outfit_id")
    private UUID outfitId;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "clothing_item_ids", columnDefinition = "uuid[]")
    private UUID[] clothingItemIds;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "media_asset_ids", columnDefinition = "uuid[]")
    private UUID[] mediaAssetIds;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "hashtags", nullable = false, columnDefinition = "text[]")
    private String[] hashtags = new String[] {};

    @Convert(converter = PostVisibilityConverter.class)
    @Column(name = "visibility", nullable = false)
    private PostVisibility visibility;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Convert(converter = PostStatusConverter.class)
    @Column(name = "status", nullable = false)
    private PostStatus status;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getAuthorUserId() {
        return authorUserId;
    }

    public void setAuthorUserId(UUID authorUserId) {
        this.authorUserId = authorUserId;
    }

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

    public UUID[] getClothingItemIds() {
        return clothingItemIds;
    }

    public void setClothingItemIds(UUID[] clothingItemIds) {
        this.clothingItemIds = clothingItemIds;
    }

    public UUID[] getMediaAssetIds() {
        return mediaAssetIds;
    }

    public void setMediaAssetIds(UUID[] mediaAssetIds) {
        this.mediaAssetIds = mediaAssetIds;
    }

    public String[] getHashtags() {
        return hashtags;
    }

    public void setHashtags(String[] hashtags) {
        this.hashtags = hashtags;
    }

    public PostVisibility getVisibility() {
        return visibility;
    }

    public void setVisibility(PostVisibility visibility) {
        this.visibility = visibility;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public PostStatus getStatus() {
        return status;
    }

    public void setStatus(PostStatus status) {
        this.status = status;
    }
}
