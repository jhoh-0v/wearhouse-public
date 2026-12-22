package modules.recommendation.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.recommendation.dto.CreateRecommendationFeedbackRequest;
import modules.recommendation.dto.DeleteRecommendationResponseData;
import modules.recommendation.dto.GenerateFromPostRecommendationRequest;
import modules.recommendation.dto.GenerateRecommendationRequest;
import modules.recommendation.dto.PaginatedResponse;
import modules.recommendation.dto.PaginationData;
import modules.recommendation.dto.RecommendationFeedbackResponseData;
import modules.recommendation.dto.RecommendationResponseData;
import modules.recommendation.entity.RecommendationEntity;
import modules.recommendation.entity.RecommendationFeedbackEntity;
import modules.recommendation.entity.RecommendationStatus;
import modules.recommendation.mapper.RecommendationFeedbackMapper;
import modules.recommendation.mapper.RecommendationMapper;
import modules.recommendation.repository.RecommendationFeedbackRepository;
import modules.recommendation.repository.RecommendationRepository;
import modules.recommendation.validator.RecommendationRequestValidator;
import modules.reference.entity.ClothingItemReferenceEntity;
import modules.reference.entity.OutfitReferenceEntity;
import modules.reference.entity.PostReferenceEntity;
import modules.reference.service.ReferenceValidationService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class RecommendationService {

    private static final int RECENT_RECOMMENDATION_DIVERSITY_LIMIT = 12;
    private static final double EXACT_RECENT_COMBINATION_PENALTY = 80.0d;
    private static final double RECENT_ITEM_PENALTY = 6.0d;

    private final RecommendationRepository recommendationRepository;
    private final RecommendationFeedbackRepository recommendationFeedbackRepository;
    private final RecommendationMapper recommendationMapper;
    private final RecommendationFeedbackMapper recommendationFeedbackMapper;
    private final RecommendationRequestValidator recommendationRequestValidator;
    private final RecommendationAiEngine recommendationAiEngine;
    private final ReferenceValidationService referenceValidationService;
    private final RecommendationCandidateRanker recommendationCandidateRanker;
    private final RecommendationOutfitCompatibilityScorer recommendationOutfitCompatibilityScorer;

    public RecommendationService(
        RecommendationRepository recommendationRepository,
        RecommendationFeedbackRepository recommendationFeedbackRepository,
        RecommendationMapper recommendationMapper,
        RecommendationFeedbackMapper recommendationFeedbackMapper,
        RecommendationRequestValidator recommendationRequestValidator,
        RecommendationAiEngine recommendationAiEngine,
        ReferenceValidationService referenceValidationService,
        RecommendationCandidateRanker recommendationCandidateRanker,
        RecommendationOutfitCompatibilityScorer recommendationOutfitCompatibilityScorer
    ) {
        this.recommendationRepository = recommendationRepository;
        this.recommendationFeedbackRepository = recommendationFeedbackRepository;
        this.recommendationMapper = recommendationMapper;
        this.recommendationFeedbackMapper = recommendationFeedbackMapper;
        this.recommendationRequestValidator = recommendationRequestValidator;
        this.recommendationAiEngine = recommendationAiEngine;
        this.referenceValidationService = referenceValidationService;
        this.recommendationCandidateRanker = recommendationCandidateRanker;
        this.recommendationOutfitCompatibilityScorer = recommendationOutfitCompatibilityScorer;
    }

    public RecommendationResponseData generateRecommendation(
        UUID authenticatedUserId,
        GenerateRecommendationRequest request
    ) {
        return generateRecommendation(authenticatedUserId, request, null);
    }

    public RecommendationResponseData generateFromPostRecommendation(
        UUID authenticatedUserId,
        GenerateFromPostRecommendationRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        PostReferenceEntity sourcePost = referenceValidationService.requireVisiblePostStyleContext(
            authenticatedUserId,
            request.getSourcePostId()
        );

        GenerateRecommendationRequest recommendationRequest = toRecommendationRequest(request, sourcePost);
        return generateRecommendation(authenticatedUserId, recommendationRequest, sourcePost.getId());
    }

    public PaginatedResponse<RecommendationResponseData> listRecommendations(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<RecommendationEntity> resultPage = recommendationRepository.findByUserIdAndStatusNot(
            authenticatedUserId,
            RecommendationStatus.dismissed,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "generatedAt"))
        );
        List<RecommendationResponseData> items = resultPage.getContent()
            .stream()
            .map(recommendationMapper::toResponse)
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

    @Transactional
    public DeleteRecommendationResponseData dismissRecommendation(UUID authenticatedUserId, UUID recommendationId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        RecommendationEntity recommendation = requireOwnedRecommendation(recommendationId, authenticatedUserId);
        recommendation.setStatus(RecommendationStatus.dismissed);
        recommendationRepository.save(recommendation);
        return new DeleteRecommendationResponseData(recommendationId, true);
    }

    private RecommendationResponseData generateRecommendation(
        UUID authenticatedUserId,
        GenerateRecommendationRequest request,
        UUID sourcePostId
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        recommendationRequestValidator.validateExcludedItemIds(request.getExcludedItemIds());
        referenceValidationService.validateRecommendationExcludedItemsOwnedByUser(
            authenticatedUserId,
            request.getExcludedItemIds()
        );

        OutfitReferenceEntity sourceOutfit = request.getSourceOutfitId() == null
            ? null
            : referenceValidationService.requireOwnedOutfit(authenticatedUserId, request.getSourceOutfitId());
        ClothingItemReferenceEntity sourceMarketplaceItem = request.getSourceMarketplaceItemId() == null
            ? null
            : referenceValidationService.requireActiveMarketplaceTryOnClothingItem(request.getSourceMarketplaceItemId());
        List<List<UUID>> recentRecommendationItemIds = loadRecentRecommendationItemIds(authenticatedUserId);

        List<ClothingItemReferenceEntity> ownedClothingItems =
            referenceValidationService.findRecommendationAvailableOwnedClothingItems(authenticatedUserId);
        Set<UUID> excludedItemIds = request.getExcludedItemIds() == null
            ? Set.of()
            : new HashSet<>(request.getExcludedItemIds());

        List<ClothingItemReferenceEntity> availableOwnedClothingItems = ownedClothingItems.stream()
            .filter(item -> !excludedItemIds.contains(item.getId()))
            .toList();
        List<RecommendationPreferenceSignal> preferenceSignals = loadPreferenceSignals(authenticatedUserId);
        List<ClothingItemReferenceEntity> rankedAvailableOwnedClothingItems = recommendationCandidateRanker.rank(
            request,
            sourceOutfit,
            sourceMarketplaceItem,
            availableOwnedClothingItems,
            preferenceSignals
        );
        List<UUID> availableOwnedClothingItemIds = availableOwnedClothingItems.stream()
            .map(ClothingItemReferenceEntity::getId)
            .toList();

        ValidatedRecommendation validatedRecommendation = generateValidatedRecommendation(
            request,
            sourceOutfit,
            sourceMarketplaceItem,
            rankedAvailableOwnedClothingItems,
            preferenceSignals,
            recentRecommendationItemIds,
            availableOwnedClothingItemIds
        );

        RecommendationEntity entity = recommendationMapper.toNewEntity(
            authenticatedUserId,
            recommendationMapper.toContext(request, sourcePostId),
            validatedRecommendation.itemIds(),
            validatedRecommendation.output(),
            Instant.now()
        );

        return recommendationMapper.toResponse(recommendationRepository.save(entity));
    }

    private GenerateRecommendationRequest toRecommendationRequest(
        GenerateFromPostRecommendationRequest request,
        PostReferenceEntity sourcePost
    ) {
        GenerateRecommendationRequest recommendationRequest = new GenerateRecommendationRequest();
        recommendationRequest.setOccasion(request.getOccasion());
        recommendationRequest.setWeatherCondition(request.getWeatherCondition());
        recommendationRequest.setTemperatureCelsius(request.getTemperatureCelsius());
        recommendationRequest.setPreferredStyle(buildPostStyleContext(request.getPreferredStyle(), sourcePost));
        recommendationRequest.setExcludedItemIds(request.getExcludedItemIds());
        recommendationRequest.setSourceOutfitId(null);
        recommendationRequest.setSourceMarketplaceItemId(null);
        return recommendationRequest;
    }

    private String buildPostStyleContext(String requestedPreferredStyle, PostReferenceEntity sourcePost) {
        LinkedHashSet<String> signals = new LinkedHashSet<>();
        addSignal(signals, requestedPreferredStyle);
        if (sourcePost.getHashtags() != null) {
            Arrays.stream(sourcePost.getHashtags()).forEach(signal -> addSignal(signals, signal));
        }

        List<UUID> sourceClothingItemIds = sourcePost.getClothingItemIds() == null
            ? List.of()
            : Arrays.asList(sourcePost.getClothingItemIds());
        for (ClothingItemReferenceEntity item : referenceValidationService.findClothingItemsByIds(sourceClothingItemIds)) {
            if (item.getStyleTags() != null) {
                Arrays.stream(item.getStyleTags()).forEach(signal -> addSignal(signals, signal));
            }
        }

        addSignal(signals, sourcePost.getTitle());
        addSignal(signals, sourcePost.getContent());

        if (signals.isEmpty()) {
            return null;
        }
        return String.join(" ", signals);
    }

    private void addSignal(LinkedHashSet<String> signals, String value) {
        if (StringUtils.hasText(value)) {
            signals.add(value.trim());
        }
    }

    private ValidatedRecommendation generateValidatedRecommendation(
        GenerateRecommendationRequest request,
        OutfitReferenceEntity sourceOutfit,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> rankedAvailableOwnedClothingItems,
        List<RecommendationPreferenceSignal> preferenceSignals,
        List<List<UUID>> recentRecommendationItemIds,
        List<UUID> availableOwnedClothingItemIds
    ) {
        try {
            IntermediateRecommendationOutput intermediateOutput = recommendationAiEngine.generate(
                request,
                sourceOutfit,
                sourceMarketplaceItem,
                rankedAvailableOwnedClothingItems,
                preferenceSignals,
                recentRecommendationItemIds
            );
            ValidatedRecommendation validatedRecommendation = validateIntermediateRecommendation(
                request,
                intermediateOutput,
                sourceMarketplaceItem,
                rankedAvailableOwnedClothingItems,
                availableOwnedClothingItemIds
            );
            if (sourceOutfit == null && isExactRecentCombination(validatedRecommendation.itemIds(), recentRecommendationItemIds)) {
                try {
                    ValidatedRecommendation diversifiedRecommendation = deterministicFallbackRecommendation(
                        request,
                        sourceMarketplaceItem,
                        rankedAvailableOwnedClothingItems,
                        recentRecommendationItemIds,
                        availableOwnedClothingItemIds
                    );
                    if (!isSameCombination(validatedRecommendation.itemIds(), diversifiedRecommendation.itemIds())) {
                        return diversifiedRecommendation;
                    }
                } catch (ApiException ignored) {
                    return validatedRecommendation;
                }
            }
            return validatedRecommendation;
        } catch (ApiException exception) {
            if (!canUseDeterministicFallback(exception, request, rankedAvailableOwnedClothingItems)) {
                throw exception;
            }

            return deterministicFallbackRecommendation(
                request,
                sourceMarketplaceItem,
                rankedAvailableOwnedClothingItems,
                recentRecommendationItemIds,
                availableOwnedClothingItemIds
            );
        }
    }

    private ValidatedRecommendation validateIntermediateRecommendation(
        GenerateRecommendationRequest request,
        IntermediateRecommendationOutput intermediateOutput,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> rankedAvailableOwnedClothingItems,
        List<UUID> availableOwnedClothingItemIds
    ) {
        recommendationRequestValidator.validateGeneratedRecommendationOutput(intermediateOutput);
        List<UUID> normalizedRecommendationIds = normalize(intermediateOutput);
        recommendationRequestValidator.validateConfidenceScore(intermediateOutput.confidenceScore());
        List<UUID> validatedRecommendationIds = recommendationRequestValidator.validateGeneratedRecommendationItems(
            normalizedRecommendationIds,
            availableOwnedClothingItemIds
        );
        validateGeneratedRecommendationCompatibility(
            request,
            sourceMarketplaceItem,
            validatedRecommendationIds,
            rankedAvailableOwnedClothingItems
        );
        return new ValidatedRecommendation(intermediateOutput, validatedRecommendationIds);
    }

    private boolean canUseDeterministicFallback(
        ApiException exception,
        GenerateRecommendationRequest request,
        List<ClothingItemReferenceEntity> availableOwnedClothingItems
    ) {
        if ("SERVICE_UNAVAILABLE".equals(exception.getErrorCode())) {
            return true;
        }

        return "RECOMMENDATION_GENERATION_FAILED".equals(exception.getErrorCode())
            && (isFormalContext(request)
                || request.getSourceMarketplaceItemId() != null
                || isStrongOccasionContext(request)
                || (requiresOuterwear(request) && hasAvailableOuterwear(availableOwnedClothingItems)));
    }

    private ValidatedRecommendation deterministicFallbackRecommendation(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> rankedAvailableOwnedClothingItems,
        List<List<UUID>> recentRecommendationItemIds,
        List<UUID> availableOwnedClothingItemIds
    ) {
        List<ClothingItemReferenceEntity> bestItems = bestDeterministicCombination(
            request,
            sourceMarketplaceItem,
            rankedAvailableOwnedClothingItems,
            recentRecommendationItemIds
        );
        if (bestItems.isEmpty()) {
            throw new ApiException(
                "RECOMMENDATION_GENERATION_FAILED",
                "Recommendation generation failed.",
                HttpStatus.BAD_REQUEST
            );
        }

        List<UUID> itemIds = bestItems.stream()
            .map(ClothingItemReferenceEntity::getId)
            .toList();
        IntermediateRecommendationOutput output = new IntermediateRecommendationOutput(
            itemIds.size() > 0 ? itemIds.get(0) : null,
            itemIds.size() > 1 ? itemIds.get(1) : null,
            itemIds.size() > 2 ? itemIds.get(2) : null,
            itemIds.size() > 3 ? itemIds.get(3) : null,
            "사용 가능한 옷 중 상황, 날씨, 카테고리 조합을 기준으로 가장 안정적인 코디를 선택했습니다.",
            null,
            itemIds
        );
        return validateIntermediateRecommendation(
            request,
            output,
            sourceMarketplaceItem,
            rankedAvailableOwnedClothingItems,
            availableOwnedClothingItemIds
        );
    }

    private List<ClothingItemReferenceEntity> bestDeterministicCombination(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> rankedItems,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        List<List<ClothingItemReferenceEntity>> baseCombinations = new ArrayList<>();
        List<ClothingItemReferenceEntity> tops = categoryItems(rankedItems, ClothingCategory.TOP);
        List<ClothingItemReferenceEntity> bottoms = categoryItems(rankedItems, ClothingCategory.BOTTOM);
        List<ClothingItemReferenceEntity> dresses = categoryItems(rankedItems, ClothingCategory.DRESS);

        for (ClothingItemReferenceEntity top : tops.stream().limit(8).toList()) {
            for (ClothingItemReferenceEntity bottom : bottoms.stream().limit(8).toList()) {
                baseCombinations.add(List.of(top, bottom));
            }
        }
        for (ClothingItemReferenceEntity dress : dresses.stream().limit(8).toList()) {
            baseCombinations.add(List.of(dress));
        }
        if (sourceMarketplaceItem != null) {
            rankedItems.stream()
                .limit(12)
                .map(List::of)
                .forEach(baseCombinations::add);
        }
        if (baseCombinations.isEmpty()) {
            rankedItems.stream()
                .filter(this::isPrimaryGarment)
                .limit(8)
                .map(List::of)
                .forEach(baseCombinations::add);
        }

        List<ClothingItemReferenceEntity> bestItems = bestCompatibleCombination(
            request,
            sourceMarketplaceItem,
            rankedItems,
            baseCombinations,
            recentRecommendationItemIds
        );
        if (!bestItems.isEmpty()) {
            return bestItems;
        }

        List<List<ClothingItemReferenceEntity>> sparsePrimaryCombinations = rankedItems.stream()
            .filter(this::isPrimaryGarment)
            .limit(8)
            .map(List::of)
            .toList();
        return bestCompatibleCombination(
            request,
            sourceMarketplaceItem,
            rankedItems,
            sparsePrimaryCombinations,
            recentRecommendationItemIds
        );
    }

    private List<ClothingItemReferenceEntity> bestCompatibleCombination(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> rankedItems,
        List<List<ClothingItemReferenceEntity>> baseCombinations,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        double bestScore = Double.NEGATIVE_INFINITY;
        List<ClothingItemReferenceEntity> bestItems = List.of();
        for (List<ClothingItemReferenceEntity> baseCombination : baseCombinations) {
            List<ClothingItemReferenceEntity> candidate = addHelpfulSupportItems(
                request,
                sourceMarketplaceItem,
                baseCombination,
                rankedItems,
                recentRecommendationItemIds
            );
            if (!recommendationOutfitCompatibilityScorer.isCompatible(
                withSourceMarketplaceItem(sourceMarketplaceItem, candidate),
                request
            )) {
                continue;
            }

            double score = recommendationOutfitCompatibilityScorer.score(
                    withSourceMarketplaceItem(sourceMarketplaceItem, candidate),
                    request
                )
                - recentRecommendationPenalty(candidate, recentRecommendationItemIds);
            if (score > bestScore) {
                bestScore = score;
                bestItems = candidate;
            }
        }
        return bestItems;
    }

    private List<ClothingItemReferenceEntity> addHelpfulSupportItems(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> baseCombination,
        List<ClothingItemReferenceEntity> rankedItems,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        List<ClothingItemReferenceEntity> selected = new ArrayList<>(baseCombination);
        addBestSupportItem(request, sourceMarketplaceItem, selected, categoryItems(rankedItems, ClothingCategory.OUTERWEAR), recentRecommendationItemIds);
        addBestSupportItem(request, sourceMarketplaceItem, selected, footwearItems(rankedItems), recentRecommendationItemIds);
        addBestSupportItem(request, sourceMarketplaceItem, selected, categoryItems(rankedItems, ClothingCategory.BAG), recentRecommendationItemIds);
        addBestSupportItem(request, sourceMarketplaceItem, selected, categoryItems(rankedItems, ClothingCategory.ACCESSORY), recentRecommendationItemIds);
        return List.copyOf(selected);
    }

    private void addBestSupportItem(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> selected,
        List<ClothingItemReferenceEntity> supportCandidates,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        double currentScore = recommendationOutfitCompatibilityScorer.score(
                withSourceMarketplaceItem(sourceMarketplaceItem, selected),
                request
            )
            - recentRecommendationPenalty(selected, recentRecommendationItemIds);
        ClothingItemReferenceEntity bestItem = null;
        double bestScore = currentScore;
        for (ClothingItemReferenceEntity supportCandidate : supportCandidates.stream().limit(6).toList()) {
            if (selected.stream().anyMatch(item -> item.getId().equals(supportCandidate.getId()))) {
                continue;
            }

            List<ClothingItemReferenceEntity> testItems = new ArrayList<>(selected);
            testItems.add(supportCandidate);
            if (!recommendationOutfitCompatibilityScorer.isCompatible(
                withSourceMarketplaceItem(sourceMarketplaceItem, testItems),
                request
            )) {
                continue;
            }

            double testScore = recommendationOutfitCompatibilityScorer.score(
                    withSourceMarketplaceItem(sourceMarketplaceItem, testItems),
                    request
                )
                - recentRecommendationPenalty(testItems, recentRecommendationItemIds);
            if (testScore > bestScore + 0.5d) {
                bestScore = testScore;
                bestItem = supportCandidate;
            }
        }
        if (bestItem != null) {
            selected.add(bestItem);
        }
    }

    private List<ClothingItemReferenceEntity> categoryItems(
        List<ClothingItemReferenceEntity> items,
        ClothingCategory category
    ) {
        return items.stream()
            .filter(item -> item.getCategory() == category)
            .toList();
    }

    private List<ClothingItemReferenceEntity> footwearItems(List<ClothingItemReferenceEntity> items) {
        return items.stream()
            .filter(item -> item.getCategory() == ClothingCategory.SHOES
                || item.getCategory() == ClothingCategory.BOOTS)
            .toList();
    }

    private double diversityAdjustedScore(
        List<ClothingItemReferenceEntity> candidate,
        GenerateRecommendationRequest request,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        return recommendationOutfitCompatibilityScorer.score(candidate, request)
            - recentRecommendationPenalty(candidate, recentRecommendationItemIds);
    }

    private double recentRecommendationPenalty(
        List<ClothingItemReferenceEntity> candidate,
        List<List<UUID>> recentRecommendationItemIds
    ) {
        if (candidate == null || candidate.isEmpty() || recentRecommendationItemIds == null || recentRecommendationItemIds.isEmpty()) {
            return 0.0d;
        }

        Set<UUID> candidateIds = candidate.stream()
            .map(ClothingItemReferenceEntity::getId)
            .collect(LinkedHashSet::new, Set::add, Set::addAll);
        double penalty = 0.0d;
        for (int index = 0; index < recentRecommendationItemIds.size(); index++) {
            Set<UUID> recentIds = normalizedIdSet(recentRecommendationItemIds.get(index));
            if (recentIds.isEmpty()) {
                continue;
            }

            double recencyWeight = 1.0d / (index + 1.0d);
            if (candidateIds.equals(recentIds)) {
                penalty += EXACT_RECENT_COMBINATION_PENALTY * recencyWeight;
            }
            for (UUID candidateId : candidateIds) {
                if (recentIds.contains(candidateId)) {
                    penalty += RECENT_ITEM_PENALTY * recencyWeight;
                }
            }
        }
        return penalty;
    }

    private boolean isExactRecentCombination(List<UUID> itemIds, List<List<UUID>> recentRecommendationItemIds) {
        if (itemIds == null || itemIds.isEmpty() || recentRecommendationItemIds == null) {
            return false;
        }
        Set<UUID> itemIdSet = normalizedIdSet(itemIds);
        return recentRecommendationItemIds.stream()
            .map(this::normalizedIdSet)
            .anyMatch(itemIdSet::equals);
    }

    private boolean isSameCombination(List<UUID> firstItemIds, List<UUID> secondItemIds) {
        return normalizedIdSet(firstItemIds).equals(normalizedIdSet(secondItemIds));
    }

    private Set<UUID> normalizedIdSet(List<UUID> itemIds) {
        if (itemIds == null) {
            return Set.of();
        }
        return itemIds.stream()
            .filter(Objects::nonNull)
            .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    private List<ClothingItemReferenceEntity> withSourceMarketplaceItem(
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<ClothingItemReferenceEntity> generatedItems
    ) {
        if (sourceMarketplaceItem == null) {
            return generatedItems;
        }

        List<ClothingItemReferenceEntity> combinedItems = new ArrayList<>();
        combinedItems.add(sourceMarketplaceItem);
        if (generatedItems != null) {
            combinedItems.addAll(generatedItems);
        }
        return combinedItems;
    }

    private boolean isPrimaryGarment(ClothingItemReferenceEntity item) {
        return item.getCategory() == ClothingCategory.TOP
            || item.getCategory() == ClothingCategory.BOTTOM
            || item.getCategory() == ClothingCategory.DRESS;
    }

    private List<RecommendationPreferenceSignal> loadPreferenceSignals(UUID authenticatedUserId) {
        List<RecommendationFeedbackEntity> recentFeedback =
            recommendationFeedbackRepository.findTop30ByUserIdOrderByCreatedAtDesc(authenticatedUserId);
        if (recentFeedback.isEmpty()) {
            return List.of();
        }

        List<UUID> recommendationIds = recentFeedback.stream()
            .map(RecommendationFeedbackEntity::getRecommendationId)
            .toList();
        Map<UUID, RecommendationEntity> recommendationById = recommendationRepository
            .findByUserIdAndIdIn(authenticatedUserId, recommendationIds)
            .stream()
            .collect(
                LinkedHashMap::new,
                (map, recommendation) -> map.put(recommendation.getId(), recommendation),
                Map::putAll
            );

        List<RecommendationPreferenceSignal> signals = new ArrayList<>();
        for (RecommendationFeedbackEntity feedback : recentFeedback) {
            RecommendationEntity recommendation = recommendationById.get(feedback.getRecommendationId());
            if (recommendation == null || recommendation.getRecommendedItemIds() == null) {
                continue;
            }

            signals.add(new RecommendationPreferenceSignal(
                Arrays.asList(recommendation.getRecommendedItemIds()),
                feedback.getFeedbackType()
            ));
        }
        return Collections.unmodifiableList(signals);
    }

    private List<List<UUID>> loadRecentRecommendationItemIds(UUID authenticatedUserId) {
        return recommendationRepository.findByUserIdAndStatusNot(
                authenticatedUserId,
                RecommendationStatus.dismissed,
                PageRequest.of(
                    0,
                    RECENT_RECOMMENDATION_DIVERSITY_LIMIT,
                    Sort.by(Sort.Direction.DESC, "generatedAt")
                )
            )
            .getContent()
            .stream()
            .map(RecommendationEntity::getRecommendedItemIds)
            .filter(Objects::nonNull)
            .map(recommendedItemIds -> Arrays.stream(recommendedItemIds)
                .filter(Objects::nonNull)
                .distinct()
                .toList())
            .filter(itemIds -> !itemIds.isEmpty())
            .toList();
    }

    public RecommendationFeedbackResponseData createFeedback(
        UUID authenticatedUserId,
        UUID recommendationId,
        CreateRecommendationFeedbackRequest request
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireOwnedRecommendation(recommendationId, authenticatedUserId);

        return recommendationFeedbackRepository.findByRecommendationIdAndUserId(recommendationId, authenticatedUserId)
            .map(existingFeedback -> {
                existingFeedback.setFeedbackType(request.getFeedbackType());
                return recommendationFeedbackMapper.toResponse(recommendationFeedbackRepository.save(existingFeedback));
            })
            .orElseGet(() -> recommendationFeedbackMapper.toResponse(
                recommendationFeedbackRepository.save(
                    recommendationFeedbackMapper.toNewEntity(
                        recommendationId,
                        authenticatedUserId,
                        request,
                        Instant.now()
                    )
                )
            ));
    }

    private RecommendationEntity requireOwnedRecommendation(UUID recommendationId, UUID authenticatedUserId) {
        return recommendationRepository.findByIdAndUserId(recommendationId, authenticatedUserId)
            .orElseThrow(() -> new ApiException(
                "RECOMMENDATION_NOT_FOUND",
                "Recommendation does not exist.",
                HttpStatus.NOT_FOUND
            ));
    }

    private void validateGeneratedRecommendationCompatibility(
        GenerateRecommendationRequest request,
        ClothingItemReferenceEntity sourceMarketplaceItem,
        List<UUID> validatedRecommendationIds,
        List<ClothingItemReferenceEntity> availableOwnedClothingItems
    ) {
        Map<UUID, ClothingItemReferenceEntity> clothingItemById = availableOwnedClothingItems.stream()
            .collect(
                LinkedHashMap::new,
                (map, clothingItem) -> map.put(clothingItem.getId(), clothingItem),
                Map::putAll
            );
        List<ClothingItemReferenceEntity> generatedItems = validatedRecommendationIds.stream()
            .map(clothingItemById::get)
            .toList();
        List<ClothingItemReferenceEntity> outfitItems = withSourceMarketplaceItem(sourceMarketplaceItem, generatedItems);

        if (!recommendationOutfitCompatibilityScorer.isCompatible(outfitItems, request)) {
            throw new ApiException(
                "RECOMMENDATION_GENERATION_FAILED",
                "Recommendation generation failed.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (requiresOuterwear(request)
            && hasAvailableOuterwear(availableOwnedClothingItems)
            && outfitItems.stream().noneMatch(item -> item.getCategory() == ClothingCategory.OUTERWEAR)) {
            throw new ApiException(
                "RECOMMENDATION_GENERATION_FAILED",
                "Recommendation generation failed.",
                HttpStatus.BAD_REQUEST
            );
        }
    }

    private boolean requiresOuterwear(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        Double temperatureCelsius = request.getTemperatureCelsius();
        if (temperatureCelsius != null && temperatureCelsius <= 15.0d) {
            return true;
        }

        String weatherCondition = request.getWeatherCondition();
        boolean wetWeather = StringUtils.hasText(weatherCondition)
            && weatherCondition.trim().toLowerCase(java.util.Locale.ROOT).contains("rain");
        wetWeather = wetWeather
            || (StringUtils.hasText(weatherCondition)
                && weatherCondition.trim().toLowerCase(java.util.Locale.ROOT).contains("snow"));
        wetWeather = wetWeather
            || (StringUtils.hasText(weatherCondition) && weatherCondition.contains("비"))
            || (StringUtils.hasText(weatherCondition) && weatherCondition.contains("눈"));
        return wetWeather && temperatureCelsius != null && temperatureCelsius <= 18.0d;
    }

    private boolean isFormalContext(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        String context = String.join(" ",
            request.getOccasion() == null ? "" : request.getOccasion(),
            request.getPreferredStyle() == null ? "" : request.getPreferredStyle()
        ).trim().toLowerCase(java.util.Locale.ROOT);
        return containsAny(context, Set.of(
            "interview", "meeting", "work", "office", "business", "formal", "classic",
            "면접", "회의", "업무", "출근", "비즈니스", "포멀", "클래식"
        ));
    }

    private boolean isStrongOccasionContext(GenerateRecommendationRequest request) {
        if (request == null) {
            return false;
        }

        String context = String.join(" ",
            request.getOccasion() == null ? "" : request.getOccasion(),
            request.getPreferredStyle() == null ? "" : request.getPreferredStyle()
        ).trim().toLowerCase(java.util.Locale.ROOT);
        return containsAny(context, Set.of(
            "exercise", "workout", "gym", "sporty", "outdoor", "date", "travel", "trip", "school", "campus",
            "운동", "헬스", "스포츠", "아웃도어", "데이트", "여행", "학교", "수업", "강의"
        ));
    }

    private boolean containsAny(String value, Set<String> targets) {
        if (!StringUtils.hasText(value)) {
            return false;
        }
        return targets.stream().anyMatch(value::contains);
    }

    private boolean hasAvailableOuterwear(List<ClothingItemReferenceEntity> availableOwnedClothingItems) {
        return availableOwnedClothingItems.stream()
            .anyMatch(item -> item.getCategory() == ClothingCategory.OUTERWEAR);
    }

    private List<UUID> normalize(IntermediateRecommendationOutput output) {
        List<UUID> normalized = new ArrayList<>();
        if (output.recommendedItemIds() != null && !output.recommendedItemIds().isEmpty()) {
            output.recommendedItemIds().stream()
                .filter(Objects::nonNull)
                .distinct()
                .forEach(normalized::add);
            return normalized;
        }

        if (output.topItemId() != null) {
            normalized.add(output.topItemId());
        }
        if (output.bottomItemId() != null) {
            normalized.add(output.bottomItemId());
        }
        if (output.outerItemId() != null) {
            normalized.add(output.outerItemId());
        }
        if (output.shoesItemId() != null) {
            normalized.add(output.shoesItemId());
        }
        return normalized;
    }

    private record ValidatedRecommendation(
        IntermediateRecommendationOutput output,
        List<UUID> itemIds
    ) {
    }
}
