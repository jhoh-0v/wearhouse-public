package modules.community.repository;

import java.util.UUID;
import modules.community.entity.PostEntity;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;
import org.springframework.data.jpa.domain.Specification;

public final class PostSpecifications {

    private PostSpecifications() {
    }

    public static Specification<PostEntity> visibleTo(UUID authenticatedUserId) {
        return (root, query, criteriaBuilder) -> criteriaBuilder.or(
            criteriaBuilder.equal(root.get("visibility"), PostVisibility.PUBLIC),
            criteriaBuilder.equal(root.get("authorUserId"), authenticatedUserId)
        );
    }

    public static Specification<PostEntity> hasVisibility(PostVisibility visibility) {
        return (root, query, criteriaBuilder) -> visibility == null
            ? criteriaBuilder.conjunction()
            : criteriaBuilder.equal(root.get("visibility"), visibility);
    }

    public static Specification<PostEntity> hasAuthor(UUID authorUserId) {
        return (root, query, criteriaBuilder) -> authorUserId == null
            ? criteriaBuilder.conjunction()
            : criteriaBuilder.equal(root.get("authorUserId"), authorUserId);
    }

    public static Specification<PostEntity> hasStatus(PostStatus status) {
        return (root, query, criteriaBuilder) -> status == null
            ? criteriaBuilder.conjunction()
            : criteriaBuilder.equal(root.get("status"), status);
    }
}
