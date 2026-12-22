package modules.reference.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "posts")
public class PostReferenceEntity {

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
    @Column(name = "hashtags", nullable = false, columnDefinition = "text[]")
    private String[] hashtags = new String[] {};

    @Column(name = "visibility", nullable = false)
    private String visibility;

    @Column(name = "status", nullable = false)
    private String status;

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

    public String[] getHashtags() {
        return hashtags;
    }

    public void setHashtags(String[] hashtags) {
        this.hashtags = hashtags;
    }

    public String getVisibility() {
        return visibility;
    }

    public void setVisibility(String visibility) {
        this.visibility = visibility;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
