package modules.closet.repository;

import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingItemEntity;
import modules.closet.entity.ClothingSeason;
import org.springframework.data.jpa.domain.Specification;

public final class ClothingItemSpecifications {

    private ClothingItemSpecifications() {
    }

    public static Specification<ClothingItemEntity> ownedBy(UUID userId) {
        return (root, query, criteriaBuilder) -> criteriaBuilder.equal(root.get("userId"), userId);
    }

    public static Specification<ClothingItemEntity> hasCategory(ClothingCategory category) {
        return (root, query, criteriaBuilder) ->
            category == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("category"), category);
    }

    public static Specification<ClothingItemEntity> hasSeason(ClothingSeason season) {
        return (root, query, criteriaBuilder) ->
            season == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("season"), season);
    }
}
