package modules.reference.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "recommendations")
public class RecommendationReferenceEntity {

    @Id
    private UUID id;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "recommended_item_ids", nullable = false, columnDefinition = "uuid[]")
    private UUID[] recommendedItemIds;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID[] getRecommendedItemIds() {
        return recommendedItemIds;
    }

    public void setRecommendedItemIds(UUID[] recommendedItemIds) {
        this.recommendedItemIds = recommendedItemIds;
    }
}
