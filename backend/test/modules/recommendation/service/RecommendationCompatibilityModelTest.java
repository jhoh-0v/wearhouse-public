package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.RecommendationCompatibilityLearningProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class RecommendationCompatibilityModelTest {

    @TempDir
    private Path tempDir;

    @Test
    void loadsFeatureWeightsAndScoresOutfit() throws Exception {
        Path weightsPath = tempDir.resolve("compatibility-weights.json");
        Files.writeString(weightsPath, """
            {
              "feature_weights": {
                "category_pair:bottom+top": 2.0,
                "preferred_style:minimal|tag_any:minimal": 2.0,
                "tag_shared:minimal": 3.0,
                "color_group:neutral": 1.0
              }
            }
            """);
        RecommendationCompatibilityLearningProperties properties = new RecommendationCompatibilityLearningProperties();
        properties.setEnabled(true);
        properties.setWeightsPath(weightsPath.toString());
        properties.setScoreMultiplier(0.5d);
        RecommendationCompatibilityModel model = new RecommendationCompatibilityModel(properties, new ObjectMapper());

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("work");
        request.setPreferredStyle("minimal");
        List<ClothingItemReferenceEntity> items = List.of(
            item(ClothingCategory.TOP, "black", ClothingSeason.ALL_SEASON, "minimal"),
            item(ClothingCategory.BOTTOM, "navy", ClothingSeason.ALL_SEASON, "minimal")
        );

        assertThat(model.score(request, items)).isEqualTo(4.5d);
    }

    @Test
    void commaSeparatedColorsAreScoredAsMultipleColorGroups() throws Exception {
        Path weightsPath = tempDir.resolve("compatibility-weights.json");
        Files.writeString(weightsPath, """
            {
              "feature_weights": {
                "color_group:neutral": 1.0,
                "color_group:accent": 2.0
              }
            }
            """);
        RecommendationCompatibilityLearningProperties properties = new RecommendationCompatibilityLearningProperties();
        properties.setEnabled(true);
        properties.setWeightsPath(weightsPath.toString());
        properties.setScoreMultiplier(1.0d);
        RecommendationCompatibilityModel model = new RecommendationCompatibilityModel(properties, new ObjectMapper());

        double score = model.score(
            new GenerateRecommendationRequest(),
            List.of(item(ClothingCategory.TOP, "black,red", ClothingSeason.ALL_SEASON, "minimal"))
        );

        assertThat(score).isEqualTo(3.0d);
    }

    private ClothingItemReferenceEntity item(
        ClothingCategory category,
        String color,
        ClothingSeason season,
        String... styleTags
    ) {
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setCategory(category);
        item.setColor(color);
        item.setSeason(season);
        item.setStyleTags(styleTags);
        return item;
    }
}
