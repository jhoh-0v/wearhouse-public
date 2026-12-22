package modules.community.mapper;

import java.time.Instant;
import java.util.UUID;
import modules.community.dto.CommentResponseData;
import modules.community.dto.CreateCommentRequest;
import modules.community.entity.CommentEntity;
import org.springframework.stereotype.Component;

@Component
public class CommentMapper {

    public CommentEntity toNewEntity(UUID postId, UUID authenticatedUserId, CreateCommentRequest request, Instant now) {
        CommentEntity entity = new CommentEntity();
        entity.setId(UUID.randomUUID());
        entity.setPostId(postId);
        entity.setUserId(authenticatedUserId);
        entity.setContentText(request.getContentText());
        entity.setCreatedAt(now);
        return entity;
    }

    public CommentResponseData toResponse(CommentEntity entity) {
        return new CommentResponseData(
            entity.getId(),
            entity.getPostId(),
            entity.getUserId(),
            entity.getContentText(),
            entity.getCreatedAt()
        );
    }
}
