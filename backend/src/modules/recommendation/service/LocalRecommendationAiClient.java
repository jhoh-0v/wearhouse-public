package modules.recommendation.service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import modules.closet.entity.ClothingCategory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
@ConditionalOnProperty(
    name = "wearhouse.recommendation.ai.provider",
    havingValue = "local",
    matchIfMissing = true
)
public class LocalRecommendationAiClient implements RecommendationAiClient {

    @Override
    public IntermediateRecommendationOutput generate(RecommendationGenerationInput input) {
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById = input.candidateItems().stream()
            .collect(Collectors.toMap(RecommendationGenerationInput.CandidateItem::id, Function.identity()));
        Set<UUID> availableCandidateItemIds = input.candidateItems().stream()
            .map(RecommendationGenerationInput.CandidateItem::id)
            .collect(LinkedHashSet::new, Set::add, Set::addAll);

        List<UUID> rankedAvailableIds = input.candidateItems().stream()
            .map(RecommendationGenerationInput.CandidateItem::id)
            .toList();
        List<UUID> selectedIds;

        if (input.sourceMarketplaceItem() != null) {
            selectedIds = selectMarketplaceComplementItems(
                diversifyOrderedIds(new ArrayList<>(rankedAvailableIds), input),
                candidateById,
                input
            );
        } else {
            Set<UUID> orderedIds = new LinkedHashSet<>();
            if (input.sourceOutfitItemIds() != null) {
                for (UUID clothingItemId : input.sourceOutfitItemIds()) {
                    if (availableCandidateItemIds.contains(clothingItemId)) {
                        orderedIds.add(clothingItemId);
                    }
                }
            }
            orderedIds.addAll(rankedAvailableIds);
            selectedIds = selectBalancedItems(diversifyOrderedIds(new ArrayList<>(orderedIds), input), candidateById, input);
        }

        UUID topItemId = selectedIds.size() > 0 ? selectedIds.get(0) : null;
        UUID bottomItemId = selectedIds.size() > 1 ? selectedIds.get(1) : null;
        UUID outerItemId = selectedIds.size() > 2 ? selectedIds.get(2) : null;
        UUID shoesItemId = selectedIds.size() > 3 ? selectedIds.get(3) : null;

        return new IntermediateRecommendationOutput(
            topItemId,
            bottomItemId,
            outerItemId,
            shoesItemId,
            null,
            null,
            selectedIds
        );
    }

    private List<UUID> selectMarketplaceComplementItems(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        RecommendationGenerationInput input
    ) {
        List<UUID> selectedIds = new ArrayList<>();
        RecommendationGenerationInput.CandidateItem sourceItem = input.sourceMarketplaceItem();
        ClothingCategory sourceCategory = sourceItem.category();

        switch (sourceCategory) {
            case TOP -> {
                addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.BOTTOM);
                addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, true, true, true, true);
            }
            case BOTTOM -> {
                addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.TOP);
                addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, true, true, true, true);
            }
            case DRESS -> addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, true, true, true, true);
            case OUTERWEAR -> {
                addTopBottomOrDress(selectedIds, orderedIds, candidateById);
                addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, false, true, true, true);
            }
            case SHOES, BOOTS -> {
                addTopBottomOrDress(selectedIds, orderedIds, candidateById);
                addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, true, false, true, true);
            }
            case BAG, ACCESSORY -> {
                addTopBottomOrDress(selectedIds, orderedIds, candidateById);
                addMarketplaceSupportItems(selectedIds, orderedIds, candidateById, true, true, true, false);
            }
        }

        if (selectedIds.isEmpty()) {
            UUID fallbackId = firstNonDuplicateSlot(orderedIds, candidateById, sourceCategory);
            if (fallbackId != null) {
                selectedIds.add(fallbackId);
            }
        }

        return selectedIds;
    }

    private void addTopBottomOrDress(
        List<UUID> selectedIds,
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById
    ) {
        UUID topId = firstCategory(orderedIds, candidateById, ClothingCategory.TOP);
        UUID bottomId = firstCategory(orderedIds, candidateById, ClothingCategory.BOTTOM);
        if (topId != null && bottomId != null) {
            selectedIds.add(topId);
            selectedIds.add(bottomId);
            return;
        }

        addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.DRESS);
    }

    private void addMarketplaceSupportItems(
        List<UUID> selectedIds,
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        boolean allowOuterwear,
        boolean allowFootwear,
        boolean allowBag,
        boolean allowAccessory
    ) {
        if (allowOuterwear) {
            addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.OUTERWEAR);
        }
        if (allowFootwear) {
            addFirstFootwear(selectedIds, orderedIds, candidateById);
        }
        if (allowBag) {
            addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.BAG);
        }
        if (allowAccessory) {
            addFirstCategory(selectedIds, orderedIds, candidateById, ClothingCategory.ACCESSORY);
        }
    }

    private void addFirstFootwear(
        List<UUID> selectedIds,
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById
    ) {
        UUID shoesId = firstCategory(orderedIds, candidateById, ClothingCategory.SHOES);
        if (shoesId != null) {
            addUnique(selectedIds, shoesId);
            return;
        }

        UUID bootsId = firstCategory(orderedIds, candidateById, ClothingCategory.BOOTS);
        if (bootsId != null) {
            addUnique(selectedIds, bootsId);
        }
    }

    private UUID firstNonDuplicateSlot(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        ClothingCategory sourceCategory
    ) {
        for (UUID itemId : orderedIds) {
            RecommendationGenerationInput.CandidateItem candidateItem = candidateById.get(itemId);
            if (candidateItem != null && normalizeTryOnSlot(candidateItem.category()) != normalizeTryOnSlot(sourceCategory)) {
                return itemId;
            }
        }
        return null;
    }

    private List<UUID> selectBalancedItems(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        RecommendationGenerationInput input
    ) {
        List<UUID> selectedIds = new ArrayList<>();
        List<UUID> contextAllowedIds = contextAllowedIds(orderedIds, candidateById, input);

        UUID topId = firstCategory(contextAllowedIds, candidateById, ClothingCategory.TOP);
        UUID bottomId = firstCategory(contextAllowedIds, candidateById, ClothingCategory.BOTTOM);
        UUID dressId = firstCategory(contextAllowedIds, candidateById, ClothingCategory.DRESS);

        if (topId != null && bottomId != null) {
            selectedIds.add(topId);
            selectedIds.add(bottomId);
        } else if (dressId != null) {
            selectedIds.add(dressId);
        }

        addFirstCategory(selectedIds, contextAllowedIds, candidateById, ClothingCategory.OUTERWEAR);
        addFirstCategory(selectedIds, contextAllowedIds, candidateById, ClothingCategory.SHOES);
        addFirstCategory(selectedIds, contextAllowedIds, candidateById, ClothingCategory.BOOTS);
        if (isTravelContext(input)) {
            addFirstCategory(selectedIds, contextAllowedIds, candidateById, ClothingCategory.BAG);
        }

        if (selectedIds.size() < 2 && dressId != null && !selectedIds.contains(dressId)) {
            selectedIds.add(dressId);
        }

        if (selectedIds.isEmpty()) {
            UUID fallbackItemId = firstPrimaryCategory(contextAllowedIds, candidateById);
            if (fallbackItemId == null && !isFormalContext(input)) {
                fallbackItemId = firstPrimaryCategory(orderedIds, candidateById);
            }
            if (fallbackItemId != null) {
                selectedIds.add(fallbackItemId);
            }
        }

        return selectedIds;
    }

    private List<UUID> diversifyOrderedIds(
        List<UUID> orderedIds,
        RecommendationGenerationInput input
    ) {
        if (input.sourceOutfitItemIds() != null && !input.sourceOutfitItemIds().isEmpty()) {
            return orderedIds;
        }
        if (input.recentRecommendationItemIds() == null || input.recentRecommendationItemIds().isEmpty()) {
            return orderedIds;
        }

        Map<UUID, Integer> originalIndexById = new java.util.HashMap<>();
        for (int index = 0; index < orderedIds.size(); index++) {
            originalIndexById.put(orderedIds.get(index), index);
        }

        return orderedIds.stream()
            .sorted(java.util.Comparator
                .comparingDouble((UUID itemId) -> recentItemPenalty(itemId, input.recentRecommendationItemIds()))
                .thenComparingInt(originalIndexById::get))
            .toList();
    }

    private double recentItemPenalty(UUID itemId, List<List<UUID>> recentRecommendationItemIds) {
        double penalty = 0.0d;
        for (int index = 0; index < recentRecommendationItemIds.size(); index++) {
            List<UUID> recentIds = recentRecommendationItemIds.get(index);
            if (recentIds != null && recentIds.contains(itemId)) {
                penalty += 1.0d / (index + 1.0d);
            }
        }
        return penalty;
    }

    private List<UUID> contextAllowedIds(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        RecommendationGenerationInput input
    ) {
        if (!isFormalContext(input)) {
            return orderedIds;
        }
        return orderedIds.stream()
            .filter(itemId -> isAllowedForFormalContext(candidateById.get(itemId)))
            .toList();
    }

    private boolean isAllowedForFormalContext(RecommendationGenerationInput.CandidateItem item) {
        if (item == null) {
            return false;
        }
        Set<String> styleTags = item.styleTags() == null
            ? Set.of()
            : item.styleTags().stream()
                .filter(StringUtils::hasText)
                .map(this::normalize)
                .collect(Collectors.toSet());
        String title = normalize(item.title());
        return styleTags.stream().noneMatch(Set.of("sporty", "outdoor", "street")::contains)
            && !containsAny(title, "shorts", "half pants", "tank", "sleeveless", "hoodie", "sweatpants", "jersey",
                "tee", "t-shirt", "short sleeve", "bermuda", "track pants", "trackpants", "training pants",
                "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok", "fila",
                "반바지", "민소매", "나시", "후드", "트레이닝", "트랙팬츠", "레깅스", "져지", "운동복",
                "샌들", "슬리퍼", "티셔츠", "반팔");
    }

    private UUID firstPrimaryCategory(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById
    ) {
        for (UUID itemId : orderedIds) {
            RecommendationGenerationInput.CandidateItem candidateItem = candidateById.get(itemId);
            if (candidateItem != null
                && (candidateItem.category() == ClothingCategory.TOP
                    || candidateItem.category() == ClothingCategory.BOTTOM
                    || candidateItem.category() == ClothingCategory.DRESS)) {
                return itemId;
            }
        }
        return null;
    }

    private void addFirstCategory(
        List<UUID> selectedIds,
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        ClothingCategory category
    ) {
        UUID itemId = firstCategory(orderedIds, candidateById, category);
        if (itemId != null && !selectedIds.contains(itemId)) {
            addUnique(selectedIds, itemId);
        }
    }

    private UUID firstCategory(
        List<UUID> orderedIds,
        Map<UUID, RecommendationGenerationInput.CandidateItem> candidateById,
        ClothingCategory category
    ) {
        for (UUID itemId : orderedIds) {
            RecommendationGenerationInput.CandidateItem candidateItem = candidateById.get(itemId);
            if (candidateItem != null && candidateItem.category() == category) {
                return itemId;
            }
        }
        return null;
    }

    private boolean isFormalContext(RecommendationGenerationInput input) {
        if (input == null) {
            return false;
        }
        String context = normalize(String.join(" ", value(input.occasion()), value(input.preferredStyle())));
        return containsAny(context,
            "interview", "meeting", "work", "office", "business", "formal", "classic",
            "면접", "회의", "업무", "출근", "비즈니스", "포멀", "클래식"
        );
    }

    private boolean isTravelContext(RecommendationGenerationInput input) {
        if (input == null) {
            return false;
        }
        String occasion = normalize(input.occasion());
        return Set.of("travel", "trip", "weekend", "여행", "주말").contains(occasion);
    }

    private boolean containsAny(String value, String... targets) {
        if (!StringUtils.hasText(value)) {
            return false;
        }
        return Arrays.stream(targets).anyMatch(value::contains);
    }

    private void addUnique(List<UUID> selectedIds, UUID itemId) {
        if (itemId != null && !selectedIds.contains(itemId)) {
            selectedIds.add(itemId);
        }
    }

    private ClothingCategory normalizeTryOnSlot(ClothingCategory category) {
        return category == ClothingCategory.BOOTS ? ClothingCategory.SHOES : category;
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private String value(String value) {
        return value == null ? "" : value;
    }
}
