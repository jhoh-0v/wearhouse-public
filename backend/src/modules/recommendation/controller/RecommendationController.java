package modules.recommendation.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.recommendation.dto.CreateRecommendationFeedbackRequest;
import modules.recommendation.dto.DataResponse;
import modules.recommendation.dto.DeleteRecommendationResponseData;
import modules.recommendation.dto.GenerateFromPostRecommendationRequest;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.recommendation.dto.PaginatedResponse;
import modules.recommendation.dto.RecommendationFeedbackResponseData;
import modules.recommendation.dto.RecommendationResponseData;
import modules.recommendation.service.RecommendationService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/recommendations")
public class RecommendationController {

    private final RecommendationService recommendationService;

    public RecommendationController(RecommendationService recommendationService) {
        this.recommendationService = recommendationService;
    }

    @GetMapping
    public PaginatedResponse<RecommendationResponseData> getRecommendations(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return recommendationService.listRecommendations(authenticatedUserId, page, pageSize);
    }

    @PostMapping("/generate")
    public DataResponse<RecommendationResponseData> generateRecommendation(
        @Valid @RequestBody GenerateRecommendationRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(recommendationService.generateRecommendation(authenticatedUserId, request));
    }

    @PostMapping("/from-post")
    public DataResponse<RecommendationResponseData> generateFromPostRecommendation(
        @Valid @RequestBody GenerateFromPostRecommendationRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(
            recommendationService.generateFromPostRecommendation(authenticatedUserId, request)
        );
    }

    @PostMapping("/{recommendationId}/feedback")
    public DataResponse<RecommendationFeedbackResponseData> createFeedback(
        @PathVariable UUID recommendationId,
        @Valid @RequestBody CreateRecommendationFeedbackRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(recommendationService.createFeedback(authenticatedUserId, recommendationId, request));
    }

    @DeleteMapping("/{recommendationId}")
    public DataResponse<DeleteRecommendationResponseData> deleteRecommendation(
        @PathVariable UUID recommendationId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(recommendationService.dismissRecommendation(authenticatedUserId, recommendationId));
    }
}
