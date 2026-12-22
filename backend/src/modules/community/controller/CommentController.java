package modules.community.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.community.dto.CommentResponseData;
import modules.community.dto.CreateCommentRequest;
import modules.community.dto.DataResponse;
import modules.community.dto.DeleteResponseData;
import modules.community.dto.PaginatedResponse;
import modules.community.dto.UpdateCommentRequest;
import modules.community.service.CommentService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/posts/{postId}/comments")
public class CommentController {

    private final CommentService commentService;

    public CommentController(CommentService commentService) {
        this.commentService = commentService;
    }

    @PostMapping
    public DataResponse<CommentResponseData> createComment(
        @PathVariable UUID postId,
        @Valid @RequestBody CreateCommentRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(commentService.createComment(authenticatedUserId, postId, request));
    }

    @GetMapping
    public PaginatedResponse<CommentResponseData> getComments(
        @PathVariable UUID postId,
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return commentService.listComments(authenticatedUserId, postId, page, pageSize);
    }

    @PatchMapping("/{commentId}")
    public DataResponse<CommentResponseData> updateComment(
        @PathVariable("postId") UUID postId,
        @PathVariable("commentId") UUID commentId,
        @Valid @RequestBody UpdateCommentRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(commentService.updateComment(authenticatedUserId, postId, commentId, request));
    }

    @DeleteMapping("/{commentId}")
    public DataResponse<DeleteResponseData> deleteComment(
        @PathVariable("postId") UUID postId,
        @PathVariable("commentId") UUID commentId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(commentService.deleteComment(authenticatedUserId, postId, commentId));
    }
}
