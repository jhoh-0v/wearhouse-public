package modules.media.repository;

import java.util.UUID;
import modules.media.entity.MediaAssetEntity;
import modules.media.entity.MediaStatus;
import modules.media.entity.MediaType;
import org.springframework.data.jpa.domain.Specification;

public final class MediaAssetSpecifications {

    private MediaAssetSpecifications() {
    }

    public static Specification<MediaAssetEntity> ownedBy(UUID ownerUserId) {
        return (root, query, criteriaBuilder) ->
            criteriaBuilder.equal(root.get("ownerUserId"), ownerUserId);
    }

    public static Specification<MediaAssetEntity> hasStatus(MediaStatus status) {
        return (root, query, criteriaBuilder) ->
            status == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("status"), status);
    }

    public static Specification<MediaAssetEntity> hasMediaType(MediaType mediaType) {
        return (root, query, criteriaBuilder) ->
            mediaType == null ? criteriaBuilder.conjunction() : criteriaBuilder.equal(root.get("mediaType"), mediaType);
    }
}
