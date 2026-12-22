package modules.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.recommendation.entity.FeedbackType;
import modules.reference.entity.ClothingItemReferenceEntity;
import org.junit.jupiter.api.Test;

class RecommendationCandidateRankerTest {

    private final RecommendationCandidateRanker ranker = new RecommendationCandidateRanker();

    @Test
    void rankPromotesPreferredStyleAndLikedSimilarItems() {
        ClothingItemReferenceEntity minimalTop = item(
            ClothingCategory.TOP,
            "black",
            ClothingSeason.ALL_SEASON,
            "minimal",
            "classic"
        );
        ClothingItemReferenceEntity sportyTop = item(
            ClothingCategory.TOP,
            "orange",
            ClothingSeason.SUMMER,
            "sporty"
        );
        ClothingItemReferenceEntity minimalBottom = item(
            ClothingCategory.BOTTOM,
            "black",
            ClothingSeason.ALL_SEASON,
            "minimal",
            "classic"
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("work");
        request.setPreferredStyle("minimal");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(sportyTop, minimalBottom, minimalTop),
            List.of(new RecommendationPreferenceSignal(
                List.of(minimalBottom.getId()),
                FeedbackType.like
            ))
        );

        assertThat(rankedItems).extracting(ClothingItemReferenceEntity::getId)
            .containsSequence(minimalBottom.getId(), minimalTop.getId());
        assertThat(rankedItems.getLast().getId()).isEqualTo(sportyTop.getId());
    }

    @Test
    void rankDemotesItemsSimilarToDislikedFeedback() {
        ClothingItemReferenceEntity dislikedReference = item(
            ClothingCategory.TOP,
            "red",
            ClothingSeason.SUMMER,
            "street"
        );
        ClothingItemReferenceEntity similarTop = item(
            ClothingCategory.TOP,
            "red",
            ClothingSeason.SUMMER,
            "street"
        );
        ClothingItemReferenceEntity neutralBottom = item(
            ClothingCategory.BOTTOM,
            "navy",
            ClothingSeason.FALL,
            "minimal"
        );

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            new GenerateRecommendationRequest(),
            null,
            null,
            List.of(dislikedReference, similarTop, neutralBottom),
            List.of(new RecommendationPreferenceSignal(
                List.of(dislikedReference.getId()),
                FeedbackType.dislike
            ))
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(neutralBottom.getId());
        assertThat(rankedItems.getLast().getId()).isEqualTo(dislikedReference.getId());
    }

    @Test
    void rankTreatsTripAsTravelOccasionAlias() {
        ClothingItemReferenceEntity outdoorTop = item(
            ClothingCategory.TOP,
            "green",
            ClothingSeason.ALL_SEASON,
            "outdoor"
        );
        ClothingItemReferenceEntity formalTop = item(
            ClothingCategory.TOP,
            "black",
            ClothingSeason.ALL_SEASON,
            "formal"
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("trip");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(formalTop, outdoorTop),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(outdoorTop.getId());
    }

    @Test
    void rankUsesLearnedPreferenceWeightsWhenConfigured() {
        RecommendationCandidateRanker learnedRanker = new RecommendationCandidateRanker(
            new RecommendationPreferenceModel(Map.of(
                "tag:minimal", 10.0d,
                "tag:sporty", -10.0d
            ), 1.0d)
        );
        ClothingItemReferenceEntity sportyTop = item(
            ClothingCategory.TOP,
            "black",
            ClothingSeason.ALL_SEASON,
            "sporty"
        );
        ClothingItemReferenceEntity minimalTop = item(
            ClothingCategory.TOP,
            "black",
            ClothingSeason.ALL_SEASON,
            "minimal"
        );

        List<ClothingItemReferenceEntity> rankedItems = learnedRanker.rank(
            new GenerateRecommendationRequest(),
            null,
            null,
            List.of(sportyTop, minimalTop),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(minimalTop.getId());
    }

    @Test
    void rankPromotesFormalItemsForInterviewBusinessContext() {
        ClothingItemReferenceEntity formalShirt = item(
            ClothingCategory.TOP,
            "White dress shirt",
            "white",
            ClothingSeason.ALL_SEASON,
            "business",
            "formal",
            "classic"
        );
        ClothingItemReferenceEntity casualShorts = item(
            ClothingCategory.BOTTOM,
            "Khaki shorts",
            "khaki",
            ClothingSeason.SUMMER,
            "casual"
        );
        ClothingItemReferenceEntity sportyHoodie = item(
            ClothingCategory.TOP,
            "Training pullover",
            "gray",
            ClothingSeason.ALL_SEASON,
            "sporty"
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("면접");
        request.setPreferredStyle("business");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(casualShorts, sportyHoodie, formalShirt),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(formalShirt.getId());
        assertThat(rankedItems).extracting(ClothingItemReferenceEntity::getId)
            .endsWith(sportyHoodie.getId(), casualShorts.getId());
    }

    @Test
    void rankInfersFormalSignalsFromTitleWhenStyleTagsAreMissing() {
        ClothingItemReferenceEntity formalShirt = item(
            ClothingCategory.TOP,
            "White dress shirt",
            "white",
            ClothingSeason.ALL_SEASON
        );
        ClothingItemReferenceEntity casualShorts = item(
            ClothingCategory.BOTTOM,
            "Khaki shorts",
            "khaki",
            ClothingSeason.SUMMER
        );
        ClothingItemReferenceEntity sportyHoodie = item(
            ClothingCategory.TOP,
            "Training hoodie",
            "gray",
            ClothingSeason.ALL_SEASON
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(casualShorts, sportyHoodie, formalShirt),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(formalShirt.getId());
        assertThat(rankedItems).extracting(ClothingItemReferenceEntity::getId)
            .contains(casualShorts.getId(), sportyHoodie.getId());
    }

    @Test
    void rankInfersFormalDressSignalsFromTitleWhenStyleTagsAreMissing() {
        ClothingItemReferenceEntity dress = item(
            ClothingCategory.DRESS,
            "Arrow Woman Blue Dress",
            "navy",
            ClothingSeason.ALL_SEASON
        );
        ClothingItemReferenceEntity trackPants = item(
            ClothingCategory.BOTTOM,
            "Manchester United Men Solid Black Track Pants",
            "black",
            ClothingSeason.ALL_SEASON
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("interview");
        request.setPreferredStyle("business");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(trackPants, dress),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(dress.getId());
    }

    @Test
    void rankInfersSportSignalsFromTrackPantsTitleWhenStyleTagsAreMissing() {
        ClothingItemReferenceEntity formalShirt = item(
            ClothingCategory.TOP,
            "White dress shirt",
            "white",
            ClothingSeason.ALL_SEASON
        );
        ClothingItemReferenceEntity trackPants = item(
            ClothingCategory.BOTTOM,
            "Manchester United Men Solid Black Track Pants",
            "black",
            ClothingSeason.ALL_SEASON
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("exercise");
        request.setPreferredStyle("sporty");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(formalShirt, trackPants),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(trackPants.getId());
    }

    @Test
    void rankTreatsSnowAsWeatherSignalForOuterwear() {
        ClothingItemReferenceEntity winterCoat = item(
            ClothingCategory.OUTERWEAR,
            "Black wool coat",
            "black",
            ClothingSeason.WINTER,
            "classic"
        );
        ClothingItemReferenceEntity summerShirt = item(
            ClothingCategory.TOP,
            "White basic shirt",
            "white",
            ClothingSeason.SUMMER,
            "minimal"
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setWeatherCondition("snow");
        request.setTemperatureCelsius(2.0d);

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(summerShirt, winterCoat),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(winterCoat.getId());
    }

    @Test
    void rankPromotesTravelReadyBagOverGenericClassicBagForTravelContext() {
        ClothingItemReferenceEntity classicDateBag = item(
            ClothingCategory.BAG,
            "Polished classic date handbag",
            "brown",
            ClothingSeason.ALL_SEASON,
            "classic",
            "date"
        );
        ClothingItemReferenceEntity travelCrossbody = item(
            ClothingCategory.BAG,
            "Outdoor travel crossbody bag",
            "brown",
            ClothingSeason.ALL_SEASON,
            "casual",
            "outdoor"
        );

        GenerateRecommendationRequest request = new GenerateRecommendationRequest();
        request.setOccasion("travel");
        request.setWeatherCondition("cloudy");
        request.setTemperatureCelsius(17.0d);
        request.setPreferredStyle("casual");

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            request,
            null,
            null,
            List.of(classicDateBag, travelCrossbody),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(travelCrossbody.getId());
    }

    @Test
    void rankPromotesMarketplaceComplementsAndDemotesDuplicateSlot() {
        ClothingItemReferenceEntity marketplaceTop = item(
            ClothingCategory.TOP,
            "Black minimal shirt",
            "black",
            ClothingSeason.ALL_SEASON,
            "minimal"
        );
        ClothingItemReferenceEntity duplicateTop = item(
            ClothingCategory.TOP,
            "White minimal shirt",
            "white",
            ClothingSeason.ALL_SEASON,
            "minimal"
        );
        ClothingItemReferenceEntity complementBottom = item(
            ClothingCategory.BOTTOM,
            "Black minimal slacks",
            "black",
            ClothingSeason.ALL_SEASON,
            "minimal"
        );

        List<ClothingItemReferenceEntity> rankedItems = ranker.rank(
            new GenerateRecommendationRequest(),
            null,
            marketplaceTop,
            List.of(duplicateTop, complementBottom),
            List.of()
        );

        assertThat(rankedItems.getFirst().getId()).isEqualTo(complementBottom.getId());
        assertThat(rankedItems.getLast().getId()).isEqualTo(duplicateTop.getId());
    }

    private ClothingItemReferenceEntity item(
        ClothingCategory category,
        String color,
        ClothingSeason season,
        String... styleTags
    ) {
        return item(category, null, color, season, styleTags);
    }

    private ClothingItemReferenceEntity item(
        ClothingCategory category,
        String title,
        String color,
        ClothingSeason season,
        String... styleTags
    ) {
        ClothingItemReferenceEntity item = new ClothingItemReferenceEntity();
        item.setId(UUID.randomUUID());
        item.setTitle(title);
        item.setCategory(category);
        item.setColor(color);
        item.setSeason(season);
        item.setStyleTags(styleTags);
        return item;
    }
}
