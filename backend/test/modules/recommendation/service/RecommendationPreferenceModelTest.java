package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.RecommendationPreferenceLearningProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class RecommendationPreferenceModelTest {

    @TempDir
    private Path tempDir;

    @Test
    void loadsFeatureWeightsAndScoresCandidateItem() throws Exception {
        Path weightsPath = tempDir.resolve("weights.json");
        Files.writeString(weightsPath, """
            {
              "feature_weights": {
                "tag:minimal": 2.0,
                "occasion:work|tag:minimal": 3.0,
                "color:black": 1.0
              }
            }
            """);
        RecommendationPreferenceLearningProperties properties = new RecommendationPreferenceLearningProperties();
        properties.setEnabled(true);
        properties.setWeightsPath(weightsPath.toString());
        properties.setScoreMultiplier(0.5d);
        RecommendationPreferenceModel model = new RecommendationPreferenceModel(properties, new ObjectMapper());

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("work");
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setCategory(ClothingCategory.TOP);
        item.setColor("black");
        item.setSeason(ClothingSeason.ALL_SEASON);
        item.setStyleTags(new String[] {"minimal"});

        assertThat(model.score(request, item)).isEqualTo(3.0d);
    }

    @Test
    void missingWeightsFileFallsBackToDisabledScoring() {
        RecommendationPreferenceLearningProperties properties = new RecommendationPreferenceLearningProperties();
        properties.setEnabled(true);
        properties.setWeightsPath(tempDir.resolve("missing.json").toString());
        RecommendationPreferenceModel model = new RecommendationPreferenceModel(properties, new ObjectMapper());

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("work");
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setCategory(ClothingCategory.TOP);
        item.setColor("black");
        item.setSeason(ClothingSeason.ALL_SEASON);
        item.setStyleTags(new String[] {"minimal"});

        assertThat(model.score(request, item)).isZero();
    }

    @Test
    void commaSeparatedColorsAreScoredAsMultipleColorFeatures() throws Exception {
        Path weightsPath = tempDir.resolve("weights.json");
        Files.writeString(weightsPath, """
            {
              "feature_weights": {
                "color:black": 1.0,
                "color:red": 2.0
              }
            }
            """);
        RecommendationPreferenceLearningProperties properties = new RecommendationPreferenceLearningProperties();
        properties.setEnabled(true);
        properties.setWeightsPath(weightsPath.toString());
        properties.setScoreMultiplier(1.0d);
        RecommendationPreferenceModel model = new RecommendationPreferenceModel(properties, new ObjectMapper());

        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setCategory(ClothingCategory.TOP);
        item.setColor("black,red");
        item.setSeason(ClothingSeason.ALL_SEASON);

        assertThat(model.score(new GenerateRecommendationRequest(), item)).isEqualTo(3.0d);
    }
}
