package modules.community.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.dto.CommentResponseData;
import modules.community.dto.CreateCommentRequest;
import modules.community.dto.DeleteResponseData;
import modules.community.dto.PaginatedResponse;
import modules.community.dto.PaginationData;
import modules.community.dto.UpdateCommentRequest;
import modules.community.entity.CommentEntity;
import modules.community.mapper.CommentMapper;
import modules.community.repository.CommentRepository;
import modules.reference.service.ReferenceValidationService;
import org.springframework.dao.DataAccessException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class CommentService {

    private final CommentRepository commentRepository;
    private final CommentMapper commentMapper;
    private final ReferenceValidationService referenceValidationService;
    private final PostService postService;

    public CommentService(
        CommentRepository commentRepository,
        CommentMapper commentMapper,
        ReferenceValidationService referenceValidationService,
        PostService postService
    ) {
        this.commentRepository = commentRepository;
        this.commentMapper = commentMapper;
        this.referenceValidationService = referenceValidationService;
        this.postService = postService;
    }

    public CommentResponseData createComment(
        UUID authenticatedUserId,
        UUID postId,
        CreateCommentRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        postService.requireVisiblePost(postId, authenticatedUserId);

        CommentEntity entity = commentMapper.toNewEntity(postId, authenticatedUserId, request, Instant.now());
        try {
            return commentMapper.toResponse(commentRepository.save(entity));
        } catch (DataAccessException ex) {
            throw new ApiException(
                "COMMENT_CREATION_FAILED",
                "Comment could not be created.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    public PaginatedResponse<CommentResponseData> listComments(
        UUID authenticatedUserId,
        UUID postId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        postService.requireVisiblePost(postId, authenticatedUserId);

        Page<CommentEntity> resultPage = commentRepository.findByPostId(
            postId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.ASC, "createdAt"))
        );

        List<CommentResponseData> items = resultPage.getContent()
            .stream()
            .map(commentMapper::toResponse)
            .toList();

        return new PaginatedResponse<>(
            items,
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    public CommentResponseData updateComment(
        UUID authenticatedUserId,
        UUID postId,
        UUID commentId,
        UpdateCommentRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        postService.requireVisiblePost(postId, authenticatedUserId);
        validateCommentContent(request.getContentText());

        CommentEntity entity = requireCommentForPost(commentId, postId);
        requireCommentAuthor(entity, authenticatedUserId, "COMMENT_UPDATE_FORBIDDEN", "User cannot modify the comment.");

        entity.setContentText(request.getContentText().trim());
        return commentMapper.toResponse(commentRepository.save(entity));
    }

    public DeleteResponseData deleteComment(UUID authenticatedUserId, UUID postId, UUID commentId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        postService.requireVisiblePost(postId, authenticatedUserId);

        CommentEntity entity = requireCommentForPost(commentId, postId);
        requireCommentAuthor(entity, authenticatedUserId, "COMMENT_DELETE_FORBIDDEN", "User cannot delete the comment.");
        commentRepository.delete(entity);
        return new DeleteResponseData(true, commentId);
    }

    private CommentEntity requireCommentForPost(UUID commentId, UUID postId) {
        CommentEntity entity = commentRepository.findById(commentId)
            .orElseThrow(() -> new ApiException(
                "COMMENT_NOT_FOUND",
                "Comment does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!entity.getPostId().equals(postId)) {
            throw new ApiException(
                "COMMENT_NOT_FOUND",
                "Comment does not exist.",
                HttpStatus.NOT_FOUND
            );
        }

        return entity;
    }

    private void requireCommentAuthor(
        CommentEntity entity,
        UUID authenticatedUserId,
        String errorCode,
        String message
    ) {
        if (!entity.getUserId().equals(authenticatedUserId)) {
            throw new ApiException(errorCode, message, HttpStatus.FORBIDDEN);
        }
    }

    private void validateCommentContent(String contentText) {
        if (contentText == null || contentText.trim().isEmpty()) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }
}
