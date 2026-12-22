package modules.recommendation.dto;

import jakarta.validation.constraints.NotNull;
import modules.recommendation.entity.FeedbackType;

public class CreateRecommendationFeedbackRequest {

    @NotNull
    private FeedbackType feedbackType;

    public FeedbackType getFeedbackType() {
        return feedbackType;
    }

    public void setFeedbackType(FeedbackType feedbackType) {
        this.feedbackType = feedbackType;
    }
}
