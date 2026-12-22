package modules.community.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.community.dto.CreatePostRequest;
import modules.community.dto.CreatePostReportRequest;
import modules.community.dto.PostBookmarkResponseData;
import modules.community.dto.PostLikeResponseData;
import modules.community.dto.PaginatedResponse;
import modules.community.dto.PaginationData;
import modules.community.dto.DeleteResponseData;
import modules.community.dto.PostHideResponseData;
import modules.community.dto.PostReportResponseData;
import modules.community.dto.PostResponseData;
import modules.community.dto.UpdatePostRequest;
import modules.community.entity.PostBookmarkEntity;
import modules.community.entity.PostEntity;
import modules.community.entity.PostHideEntity;
import modules.community.entity.PostLikeEntity;
import modules.community.entity.PostReportEntity;
import modules.community.entity.PostStatus;
import modules.community.entity.PostVisibility;
import modules.community.mapper.PostMapper;
import modules.community.mapper.PostReportMapper;
import modules.community.repository.CommentRepository;
import modules.community.repository.PostBookmarkRepository;
import modules.community.repository.PostHideRepository;
import modules.community.repository.PostLikeRepository;
import modules.community.repository.PostRepository;
import modules.community.repository.PostReportRepository;
import modules.community.validator.CreatePostRequestValidator;
import modules.community.validator.UpdatePostRequestValidator;
import modules.reference.service.ReferenceValidationService;
import modules.user.service.UserPrivacyService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class PostService {

    private final PostRepository postRepository;
    private final PostLikeRepository postLikeRepository;
    private final PostBookmarkRepository postBookmarkRepository;
    private final PostHideRepository postHideRepository;
    private final PostReportRepository postReportRepository;
    private final CommentRepository commentRepository;
    private final PostMapper postMapper;
    private final PostReportMapper postReportMapper;
    private final CreatePostRequestValidator createPostRequestValidator;
    private final UpdatePostRequestValidator updatePostRequestValidator;
    private final ReferenceValidationService referenceValidationService;
    private final UserPrivacyService userPrivacyService;

    public PostService(
        PostRepository postRepository,
        PostLikeRepository postLikeRepository,
        PostBookmarkRepository postBookmarkRepository,
        PostHideRepository postHideRepository,
        PostReportRepository postReportRepository,
        CommentRepository commentRepository,
        PostMapper postMapper,
        PostReportMapper postReportMapper,
        CreatePostRequestValidator createPostRequestValidator,
        UpdatePostRequestValidator updatePostRequestValidator,
        ReferenceValidationService referenceValidationService,
        UserPrivacyService userPrivacyService
    ) {
        this.postRepository = postRepository;
        this.postLikeRepository = postLikeRepository;
        this.postBookmarkRepository = postBookmarkRepository;
        this.postHideRepository = postHideRepository;
        this.postReportRepository = postReportRepository;
        this.commentRepository = commentRepository;
        this.postMapper = postMapper;
        this.postReportMapper = postReportMapper;
        this.createPostRequestValidator = createPostRequestValidator;
        this.updatePostRequestValidator = updatePostRequestValidator;
        this.referenceValidationService = referenceValidationService;
        this.userPrivacyService = userPrivacyService;
    }

    public PostResponseData createPost(UUID authenticatedUserId, CreatePostRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        createPostRequestValidator.validate(authenticatedUserId, request);

        PostEntity postEntity = postMapper.toNewEntity(authenticatedUserId, request, Instant.now());
        return toResponseWithInteractions(postRepository.save(postEntity), authenticatedUserId);
    }

    public PaginatedResponse<PostResponseData> listPosts(
        UUID authenticatedUserId,
        int page,
        int pageSize,
        PostVisibility visibility,
        UUID authorUserId,
        PostStatus status,
        String sort
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        String normalizedSort = normalizeSort(sort);

        Page<PostEntity> resultPage = "popular".equals(normalizedSort)
            ? postRepository.findVisiblePostsOrderByPopularity(
                authenticatedUserId,
                visibility == null ? null : visibility.getApiValue(),
                authorUserId,
                status == null ? null : status.getApiValue(),
                PageRequest.of(page - 1, pageSize)
            )
            : postRepository.findVisiblePostsOrderByCreatedAt(
                authenticatedUserId,
                visibility == null ? null : visibility.getApiValue(),
                authorUserId,
                status == null ? null : status.getApiValue(),
                PageRequest.of(page - 1, pageSize)
            );

        List<PostResponseData> items = resultPage.getContent()
            .stream()
            .map(entity -> toResponseWithInteractions(entity, authenticatedUserId))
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

    public PostResponseData getPost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        return toResponseWithInteractions(requireVisiblePost(postId, authenticatedUserId), authenticatedUserId);
    }

    public PaginatedResponse<PostResponseData> listDiscoverPosts(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<PostEntity> resultPage = postRepository.findDiscoverPosts(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize)
        );
        List<PostResponseData> items = resultPage.getContent()
            .stream()
            .map(entity -> toResponseWithInteractions(entity, authenticatedUserId))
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

    public PostResponseData updatePost(UUID authenticatedUserId, UUID postId, UpdatePostRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        PostEntity postEntity = requireOwnedPost(postId, authenticatedUserId);
        updatePostRequestValidator.validate(authenticatedUserId, request);
        postMapper.applyUpdates(postEntity, request, Instant.now());
        return toResponseWithInteractions(postRepository.save(postEntity), authenticatedUserId);
    }

    public DeleteResponseData deletePost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        PostEntity postEntity = requireOwnedPost(postId, authenticatedUserId);
        postEntity.setStatus(PostStatus.DELETED);
        postEntity.setUpdatedAt(Instant.now());
        postRepository.save(postEntity);
        return new DeleteResponseData(true, postId);
    }

    public long countUserActivePosts(UUID userId) {
        return postRepository.countByAuthorUserIdAndStatus(userId, PostStatus.ACTIVE);
    }

    public long countUserReceivedLikes(UUID userId) {
        return postLikeRepository.countReceivedLikesByAuthorUserId(userId);
    }

    public PostLikeResponseData likePost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireVisiblePost(postId, authenticatedUserId);

        if (!postLikeRepository.existsByPostIdAndUserId(postId, authenticatedUserId)) {
            PostLikeEntity entity = new PostLikeEntity();
            entity.setId(UUID.randomUUID());
            entity.setPostId(postId);
            entity.setUserId(authenticatedUserId);
            entity.setCreatedAt(Instant.now());
            postLikeRepository.save(entity);
        }

        return likeState(postId, authenticatedUserId);
    }

    public PostLikeResponseData unlikePost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireVisiblePost(postId, authenticatedUserId);

        postLikeRepository.findByPostIdAndUserId(postId, authenticatedUserId)
            .ifPresent(postLikeRepository::delete);

        return likeState(postId, authenticatedUserId);
    }

    public PaginatedResponse<PostResponseData> listBookmarkedPosts(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<PostEntity> resultPage = postRepository.findVisibleBookmarkedPosts(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize)
        );
        List<PostResponseData> items = resultPage.getContent()
            .stream()
            .map(entity -> toResponseWithInteractions(entity, authenticatedUserId))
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

    public PaginatedResponse<PostResponseData> listHiddenPosts(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<PostEntity> resultPage = postRepository.findHiddenPosts(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize)
        );
        List<PostResponseData> items = resultPage.getContent()
            .stream()
            .map(entity -> toResponseWithInteractions(entity, authenticatedUserId))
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

    public PostBookmarkResponseData bookmarkPost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireVisiblePost(postId, authenticatedUserId);

        if (!postBookmarkRepository.existsByPostIdAndUserId(postId, authenticatedUserId)) {
            PostBookmarkEntity entity = new PostBookmarkEntity();
            entity.setId(UUID.randomUUID());
            entity.setPostId(postId);
            entity.setUserId(authenticatedUserId);
            entity.setCreatedAt(Instant.now());
            postBookmarkRepository.save(entity);
        }

        return bookmarkState(postId, authenticatedUserId);
    }

    public PostBookmarkResponseData unbookmarkPost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireVisiblePost(postId, authenticatedUserId);

        postBookmarkRepository.findByPostIdAndUserId(postId, authenticatedUserId)
            .ifPresent(postBookmarkRepository::delete);

        return bookmarkState(postId, authenticatedUserId);
    }

    public PostHideResponseData hidePost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireVisiblePost(postId, authenticatedUserId);

        if (!postHideRepository.existsByPostIdAndUserId(postId, authenticatedUserId)) {
            PostHideEntity entity = new PostHideEntity();
            entity.setId(UUID.randomUUID());
            entity.setPostId(postId);
            entity.setUserId(authenticatedUserId);
            entity.setCreatedAt(Instant.now());
            postHideRepository.save(entity);
        }

        return hideState(postId, authenticatedUserId);
    }

    public PostHideResponseData unhidePost(UUID authenticatedUserId, UUID postId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireExistingPost(postId);

        postHideRepository.findByPostIdAndUserId(postId, authenticatedUserId)
            .ifPresent(postHideRepository::delete);

        return hideState(postId, authenticatedUserId);
    }

    public PostReportResponseData reportPost(
        UUID authenticatedUserId,
        UUID postId,
        CreatePostReportRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        PostEntity post = requireVisiblePost(postId, authenticatedUserId);
        if (post.getAuthorUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "POST_REPORT_SELF_FORBIDDEN",
                "User cannot report their own post.",
                HttpStatus.BAD_REQUEST
            );
        }
        validateReportRequest(request);

        return postReportRepository.findByPostIdAndReporterUserId(postId, authenticatedUserId)
            .map(postReportMapper::toResponse)
            .orElseGet(() -> {
                PostReportEntity report = new PostReportEntity();
                report.setId(UUID.randomUUID());
                report.setPostId(postId);
                report.setReporterUserId(authenticatedUserId);
                report.setReason(request.getReason());
                report.setDetail(normalizeReportDetail(request.getDetail()));
                report.setCreatedAt(Instant.now());
                return postReportMapper.toResponse(postReportRepository.save(report));
            });
    }

    public PostEntity requireVisiblePost(UUID postId, UUID authenticatedUserId) {
        PostEntity postEntity = postRepository.findById(postId)
            .orElseThrow(() -> new ApiException(
                "POST_NOT_FOUND",
                "Post does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!isVisibleTo(authenticatedUserId, postEntity)) {
            throw new ApiException(
                "POST_ACCESS_DENIED",
                "User cannot access this post.",
                HttpStatus.FORBIDDEN
            );
        }

        return postEntity;
    }

    private PostEntity requireOwnedPost(UUID postId, UUID authenticatedUserId) {
        PostEntity postEntity = requireExistingPost(postId);

        if (!postEntity.getAuthorUserId().equals(authenticatedUserId)) {
            throw new ApiException(
                "POST_UPDATE_FORBIDDEN",
                "User cannot modify the post.",
                HttpStatus.FORBIDDEN
            );
        }

        return postEntity;
    }

    private PostEntity requireExistingPost(UUID postId) {
        return postRepository.findById(postId)
            .orElseThrow(() -> new ApiException(
                "POST_NOT_FOUND",
                "Post does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }

    private boolean isVisibleTo(UUID authenticatedUserId, PostEntity postEntity) {
        return postEntity.getStatus() != PostStatus.DELETED
            && (postEntity.getAuthorUserId().equals(authenticatedUserId)
            || (postEntity.getVisibility() == PostVisibility.PUBLIC
            && userPrivacyService.canViewPublicContent(authenticatedUserId, postEntity.getAuthorUserId())));
    }

    private PostResponseData toResponseWithInteractions(PostEntity entity, UUID authenticatedUserId) {
        return postMapper.toResponse(
            entity,
            commentRepository.countByPostId(entity.getId()),
            postLikeRepository.countByPostId(entity.getId()),
            postLikeRepository.existsByPostIdAndUserId(entity.getId(), authenticatedUserId),
            postBookmarkRepository.countByPostId(entity.getId()),
            postBookmarkRepository.existsByPostIdAndUserId(entity.getId(), authenticatedUserId)
        );
    }

    private PostLikeResponseData likeState(UUID postId, UUID authenticatedUserId) {
        return new PostLikeResponseData(
            postId,
            postLikeRepository.countByPostId(postId),
            postLikeRepository.existsByPostIdAndUserId(postId, authenticatedUserId)
        );
    }

    private PostBookmarkResponseData bookmarkState(UUID postId, UUID authenticatedUserId) {
        return new PostBookmarkResponseData(
            postId,
            postBookmarkRepository.countByPostId(postId),
            postBookmarkRepository.existsByPostIdAndUserId(postId, authenticatedUserId)
        );
    }

    private PostHideResponseData hideState(UUID postId, UUID authenticatedUserId) {
        return new PostHideResponseData(
            postId,
            postHideRepository.existsByPostIdAndUserId(postId, authenticatedUserId)
        );
    }

    private String normalizeSort(String sort) {
        if (sort == null || sort.isBlank()) {
            return "latest";
        }
        if ("latest".equals(sort) || "popular".equals(sort)) {
            return sort;
        }
        throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
    }

    private void validateReportRequest(CreatePostReportRequest request) {
        if (request.getReason() == null) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }

        String detail = request.getDetail();
        if (detail != null && detail.trim().length() > 500) {
            throw new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
        }
    }

    private String normalizeReportDetail(String detail) {
        if (detail == null) {
            return null;
        }
        String trimmed = detail.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
