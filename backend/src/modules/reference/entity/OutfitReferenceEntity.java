package modules.reference.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "outfits")
public class OutfitReferenceEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "clothing_item_ids", nullable = false, columnDefinition = "uuid[]")
    private UUID[] clothingItemIds;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getUserId() {
        return userId;
    }

    public void setUserId(UUID userId) {
        this.userId = userId;
    }

    public UUID[] getClothingItemIds() {
        return clothingItemIds;
    }

    public void setClothingItemIds(UUID[] clothingItemIds) {
        this.clothingItemIds = clothingItemIds;
    }
}
