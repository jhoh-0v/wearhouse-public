package modules.recommendation.service;

public interface RecommendationAiClient {

    IntermediateRecommendationOutput generate(RecommendationGenerationInput input);
}
