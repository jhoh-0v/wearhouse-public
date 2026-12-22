package modules.community.controller;

import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.community.dto.CreatePostRequest;
import modules.community.dto.CreatePostReportRequest;
import modules.community.dto.DataResponse;
import modules.community.dto.DeleteResponseData;
import modules.community.dto.PaginatedResponse;
import modules.community.dto.PostBookmarkResponseData;
import modules.community.dto.PostHideResponseData;
import modules.community.dto.PostLikeResponseData;
import modules.community.dto.PostReportResponseData;
import modules.community.dto.PostResponseData;
import modules.community.dto.UpdatePostRequest;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;
import modules.community.service.PostService;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/posts")
public class PostController {

    private final PostService postService;

    public PostController(PostService postService) {
        this.postService = postService;
    }

    @PostMapping
    public DataResponse<PostResponseData> createPost(
        @Valid @RequestBody CreatePostRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.createPost(authenticatedUserId, request));
    }

    @GetMapping
    public PaginatedResponse<PostResponseData> getPosts(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        @RequestParam(required = false) String visibility,
        @RequestParam(name = "author_user_id", required = false) UUID authorUserId,
        @RequestParam(required = false) String status,
        @RequestParam(required = false) String sort,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return postService.listPosts(
            authenticatedUserId,
            page,
            pageSize,
            parseVisibility(visibility),
            authorUserId,
            parseStatus(status),
            sort
        );
    }

    @GetMapping("/bookmarks")
    public PaginatedResponse<PostResponseData> getBookmarkedPosts(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return postService.listBookmarkedPosts(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/hidden")
    public PaginatedResponse<PostResponseData> getHiddenPosts(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return postService.listHiddenPosts(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/discover")
    public PaginatedResponse<PostResponseData> getDiscoverPosts(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return postService.listDiscoverPosts(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/{postId}")
    public DataResponse<PostResponseData> getPost(
        @PathVariable UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.getPost(authenticatedUserId, postId));
    }

    @PatchMapping("/{postId}")
    public DataResponse<PostResponseData> updatePost(
        @PathVariable UUID postId,
        @Valid @RequestBody UpdatePostRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.updatePost(authenticatedUserId, postId, request));
    }

    @DeleteMapping("/{postId}")
    public DataResponse<DeleteResponseData> deletePost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.deletePost(authenticatedUserId, postId));
    }

    @PostMapping("/{postId}/like")
    public DataResponse<PostLikeResponseData> likePost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.likePost(authenticatedUserId, postId));
    }

    @DeleteMapping("/{postId}/like")
    public DataResponse<PostLikeResponseData> unlikePost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.unlikePost(authenticatedUserId, postId));
    }

    @PostMapping("/{postId}/bookmark")
    public DataResponse<PostBookmarkResponseData> bookmarkPost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.bookmarkPost(authenticatedUserId, postId));
    }

    @DeleteMapping("/{postId}/bookmark")
    public DataResponse<PostBookmarkResponseData> unbookmarkPost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.unbookmarkPost(authenticatedUserId, postId));
    }

    @PostMapping("/{postId}/hide")
    public DataResponse<PostHideResponseData> hidePost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.hidePost(authenticatedUserId, postId));
    }

    @DeleteMapping("/{postId}/hide")
    public DataResponse<PostHideResponseData> unhidePost(
        @PathVariable("postId") UUID postId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.unhidePost(authenticatedUserId, postId));
    }

    @PostMapping("/{postId}/report")
    public DataResponse<PostReportResponseData> reportPost(
        @PathVariable("postId") UUID postId,
        @Valid @RequestBody CreatePostReportRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(postService.reportPost(authenticatedUserId, postId, request));
    }

    private PostVisibility parseVisibility(String value) {
        if (value == null) {
            return null;
        }

        try {
            return PostVisibility.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private PostStatus parseStatus(String value) {
        if (value == null) {
            return null;
        }

        try {
            return PostStatus.fromApiValue(value);
        } catch (IllegalArgumentException exception) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }
}
