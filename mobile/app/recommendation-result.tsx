import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import {
  ActionButton,
  BackButton,
  EmptyState,
  ErrorBanner,
  getPressedStyle,
} from '../src/components/ui';
import { goBackOrReplace } from '../src/navigation/back';
import {
  createVirtualTryOnPreview,
  generateRecommendation,
  generateRecommendationFromPost,
  submitRecommendationFeedback,
} from '../src/services/api';
import {
  getClothingCategoryLabel,
  getClothingItemDisplayTitle,
  getClothingSeasonLabel,
  getClothingStyleTagLabels,
} from '../src/services/clothing-labels';
import { getApiErrorMessage } from '../src/services/error-messages';
import {
  getRecommendationResultSnapshot,
  setRecommendationResultSnapshot,
  type RecommendationResultSnapshot,
} from '../src/state/generated-result-store';
import { preferredStyleOptions } from '../src/state/style-preference';
import { useSession } from '../src/state/session-context';
import { getWeatherConditionLabel } from '../src/services/weather';
import {
  buildVirtualTryOnPreviewCacheKey,
  buildVirtualTryOnPreviewRequest,
  createCachedVirtualTryOnPreview,
} from '../src/services/virtual-tryon-preview-cache';
import type {
  ClothingItem,
  FeedbackType,
  RecommendationFeedback,
  RecommendationStatus,
  RecommendationType,
} from '../src/services/types';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

const occasions = [
  { id: 'work', label: '업무' },
  { id: 'class', label: '수업' },
  { id: 'meeting', label: '미팅' },
  { id: 'date', label: '데이트' },
  { id: 'interview', label: '면접' },
  { id: 'trip', label: '여행' },
  { id: 'exercise', label: '운동' },
  { id: 'casual', label: '일상' },
];

function getRecommendationTypeLabel(type: RecommendationType) {
  switch (type) {
    case 'outfit_suggestion':
      return '코디 추천';
    case 'item_suggestion':
      return '옷 추천';
    case 'styling_advice':
      return '스타일링 조언';
    case 'seasonal_rotation':
      return '계절별 순환';
    case 'occasion_based':
      return '상황별 추천';
  }
}

function getRecommendationStatusLabel(status: RecommendationStatus) {
  switch (status) {
    case 'generated':
      return '추천 완료';
    case 'delivered':
      return '확인 완료';
    case 'dismissed':
      return '숨긴 추천';
    case 'saved':
      return '저장 완료';
  }
}

function getFeedbackTypeLabel(feedbackType: FeedbackType) {
  switch (feedbackType) {
    case 'like':
      return '좋아요';
    case 'dislike':
      return '별로예요';
    case 'neutral':
      return '보통';
  }
}

function getOccasionLabel(value: string | null | undefined) {
  return occasions.find((occasion) => occasion.id === value)?.label ?? value ?? '없음';
}

function getPreferredStyleLabel(value: string | null | undefined) {
  return preferredStyleOptions.find((styleOption) => styleOption.id === value)?.label ?? value ?? '미입력';
}

function getItemLabel(item: ClothingItem | undefined) {
  return item ? getClothingItemDisplayTitle(item) : '찾을 수 없는 옷';
}

export default function RecommendationResultScreen() {
  const router = useRouter();
  const { accessToken, user } = useSession();
  const [snapshot, setSnapshot] = useState(() => getRecommendationResultSnapshot());
  const [feedback, setFeedback] = useState<RecommendationFeedback | null>(null);
  const [feedbackPending, setFeedbackPending] = useState<FeedbackType | null>(null);
  const [retryPending, setRetryPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!snapshot) {
    return (
      <ScreenScrollView>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/recommend')} />
        <EmptyState
          title="추천 결과가 없어요"
          subtitle="다시 추천받으면 결과를 볼 수 있어요."
          icon="sparkles-outline"
          actionLabel="추천받기"
          onAction={() => router.replace('/recommend')}
        />
      </ScreenScrollView>
    );
  }

  const {
    recommendation,
    closetItems,
    imageUriByItemId,
    sourceMarketplaceItem,
    sourceMarketplaceImageUri,
    tryOnPreviewCacheKey,
  } = snapshot;
  const recommendedItemIds = recommendation.recommended_item_ids;
  const closetById = new Map(closetItems.map((item) => [item.id, item]));
  const temperatureLabel = recommendation.context.temperature_celsius == null
    ? '기온 없음'
    : `${recommendation.context.temperature_celsius}°C`;
  const summaryChips = [
    { label: '유형', value: getRecommendationTypeLabel(recommendation.recommendation_type) },
    { label: '상황', value: getOccasionLabel(recommendation.context.occasion) },
    { label: '스타일', value: getPreferredStyleLabel(recommendation.context.preferred_style) },
    {
      label: '날씨',
      value: `${getWeatherConditionLabel(recommendation.context.weather_condition)} · ${temperatureLabel}`,
    },
  ];

  const handleSubmitFeedback = async (feedbackType: FeedbackType) => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    setFeedbackPending(feedbackType);
    setError(null);

    try {
      const response = await submitRecommendationFeedback(accessToken, recommendation.id, feedbackType);
      setFeedback(response.data);
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '피드백이 저장되지 않았어요.'));
    } finally {
      setFeedbackPending(null);
    }
  };

  const handleOpenVirtualTryOn = () => {
    if (recommendedItemIds.length === 0) {
      return;
    }

    router.push({
      pathname: '/virtual-fitting',
      params: {
        itemIds: recommendedItemIds.join(','),
        sourceOutfitId: recommendation.context.source_outfit_id ?? undefined,
        marketplaceItemId: recommendation.context.source_marketplace_item_id ?? undefined,
        previewCacheKey: tryOnPreviewCacheKey ?? undefined,
      },
    });
  };

  const prefetchTryOnPreview = (
    nextSnapshot: RecommendationResultSnapshot,
    nextTryOnPreviewCacheKey: string | null
  ) => {
    if (!accessToken || !nextTryOnPreviewCacheKey) {
      return;
    }

    const previewRequest = buildVirtualTryOnPreviewRequest({
      userId: user?.id,
      clothingItemIds: nextSnapshot.recommendation.recommended_item_ids,
      marketplaceItemId: nextSnapshot.recommendation.context.source_marketplace_item_id,
      sourceOutfitId: nextSnapshot.recommendation.context.source_outfit_id,
    });

    if (!previewRequest) {
      return;
    }

    void createCachedVirtualTryOnPreview(nextTryOnPreviewCacheKey, async () => {
      const response = await createVirtualTryOnPreview(accessToken, previewRequest);
      return response.data;
    }).catch(() => undefined);
  };

  const handleRegenerateRecommendation = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    setRetryPending(true);
    setError(null);

    try {
      const requestContext = recommendation.context;
      const excludedItemIds =
        requestContext.excluded_item_ids && requestContext.excluded_item_ids.length > 0
          ? requestContext.excluded_item_ids
          : undefined;
      const requestBody = {
        occasion: requestContext.occasion,
        weather_condition: requestContext.weather_condition,
        temperature_celsius: requestContext.temperature_celsius,
        preferred_style: requestContext.preferred_style,
        excluded_item_ids: excludedItemIds,
      };
      const response = requestContext.source_post_id
        ? await generateRecommendationFromPost(accessToken, {
            source_post_id: requestContext.source_post_id,
            ...requestBody,
          })
        : await generateRecommendation(accessToken, {
            ...requestBody,
            source_outfit_id: requestContext.source_outfit_id,
            source_marketplace_item_id: requestContext.source_marketplace_item_id,
          });
      const nextTryOnPreviewCacheKey = buildVirtualTryOnPreviewCacheKey({
        userId: user?.id,
        clothingItemIds: response.data.recommended_item_ids,
        marketplaceItemId: response.data.context.source_marketplace_item_id,
        sourceOutfitId: response.data.context.source_outfit_id,
      });
      const nextSnapshot: RecommendationResultSnapshot = {
        ...snapshot,
        recommendation: response.data,
        tryOnPreviewCacheKey: nextTryOnPreviewCacheKey,
      };

      setSnapshot(nextSnapshot);
      setRecommendationResultSnapshot(nextSnapshot);
      setFeedback(null);
      prefetchTryOnPreview(nextSnapshot, nextTryOnPreviewCacheKey);
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '다시 추천받지 못했어요.'));
    } finally {
      setRetryPending(false);
    }
  };

  return (
    <ScreenScrollView>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/recommend')} />

      <View style={styles.resultCard}>
        <View style={styles.resultHeader}>
          <View style={styles.resultHeaderCopy}>
            <Text style={styles.resultEyebrow}>AI STYLING</Text>
            <Text style={styles.resultTitle}>추천 결과</Text>
          </View>
          <View style={styles.resultStatusPill}>
            <Ionicons name="sparkles" size={13} color={colors.accent} />
            <Text style={styles.resultStatus}>{getRecommendationStatusLabel(recommendation.status)}</Text>
          </View>
        </View>

        <View style={styles.resultSummaryGrid}>
          {summaryChips.map((chip) => (
            <View key={chip.label} style={styles.resultSummaryChip}>
              <Text style={styles.resultSummaryLabel}>{chip.label}</Text>
              <Text style={styles.resultSummaryValue} numberOfLines={1}>{chip.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.rationaleBox}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={styles.rationale}>선택한 조건에 맞는 조합을 추천했어요.</Text>
        </View>

        <View style={styles.recommendedList}>
          {sourceMarketplaceItem ? (
            <View style={[styles.recommendedCard, styles.sourceRecommendedCard]}>
              <View style={styles.recommendedImageWrap}>
                {sourceMarketplaceImageUri ? (
                  <Image source={{ uri: sourceMarketplaceImageUri }} style={styles.recommendedImage} resizeMode="contain" />
                ) : (
                  <View style={[styles.recommendedImage, styles.recommendedImageFallback]}>
                    <Ionicons name="image-outline" size={18} color={colors.muted} />
                  </View>
                )}
              </View>
              <View style={styles.recommendedBody}>
                <Text style={styles.sourceRecommendedLabel}>마켓 상품</Text>
                <Text style={styles.recommendedTitle} numberOfLines={2}>{sourceMarketplaceItem.title}</Text>
                {sourceMarketplaceItem.category ? (
                  <Text style={styles.recommendedMeta} numberOfLines={1}>
                    {getClothingCategoryLabel(sourceMarketplaceItem.category)}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {recommendedItemIds.map((itemId) => {
            const item = closetById.get(itemId);

            return (
              <View key={itemId} style={styles.recommendedCard}>
                <View style={styles.recommendedImageWrap}>
                  {imageUriByItemId[itemId] ? (
                    <Image source={{ uri: imageUriByItemId[itemId] }} style={styles.recommendedImage} resizeMode="contain" />
                  ) : (
                    <View style={[styles.recommendedImage, styles.recommendedImageFallback]}>
                      <Ionicons name="image-outline" size={18} color={colors.muted} />
                    </View>
                  )}
                </View>

                <View style={styles.recommendedBody}>
                  <Text style={styles.recommendedTitle} numberOfLines={2}>{getItemLabel(item)}</Text>
                  <Text style={styles.recommendedMeta} numberOfLines={1}>
                    {[getClothingSeasonLabel(item?.season) || '계절 미입력', item?.material ?? '소재 미입력'].join(' · ')}
                  </Text>
                  {item?.style_tags && item.style_tags.length > 0 ? (
                    <View style={styles.recommendedTagPill}>
                      <Text style={styles.recommendedTags} numberOfLines={1}>
                        {getClothingStyleTagLabels(item.style_tags).join(' / ')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>

        <ActionButton
          title="이 코디로 가상 피팅하기"
          icon="sparkles-outline"
          onPress={handleOpenVirtualTryOn}
          disabled={recommendedItemIds.length === 0}
          style={styles.actionButton}
        />

        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            retryPending && styles.secondaryButtonDisabled,
            getPressedStyle(pressed, retryPending),
          ]}
          onPress={() => void handleRegenerateRecommendation()}
          disabled={retryPending}
        >
          {retryPending ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Ionicons name="refresh" size={16} color={colors.text} />
          )}
          <Text style={styles.secondaryButtonText}>{retryPending ? '다시 추천 중' : '다시 추천받기'}</Text>
        </Pressable>

        <View style={styles.feedbackBlock}>
          <Text style={styles.feedbackTitle}>추천 피드백</Text>
          <View style={styles.feedbackRow}>
            {(['like', 'dislike', 'neutral'] as FeedbackType[]).map((feedbackType) => {
              const isActive = feedback?.feedback_type === feedbackType;
              const isSubmitting = feedbackPending === feedbackType;

              return (
                <Pressable
                  key={feedbackType}
                  style={[styles.feedbackButton, isActive && styles.feedbackButtonActive]}
                  onPress={() => void handleSubmitFeedback(feedbackType)}
                  disabled={Boolean(feedbackPending)}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color={isActive ? '#fff' : colors.text} />
                  ) : (
                    <Text style={[styles.feedbackButtonText, isActive && styles.feedbackButtonTextActive]}>
                      {getFeedbackTypeLabel(feedbackType)}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          {feedback ? (
            <Text style={styles.feedbackMeta}>피드백을 저장했어요.</Text>
          ) : null}
        </View>

        {error ? <ErrorBanner message={error} /> : null}
      </View>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.lg,
  },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  resultHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  resultEyebrow: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    letterSpacing: 1.2,
    color: colors.accent,
  },
  resultTitle: {
    marginTop: 4,
    fontSize: 24,
    lineHeight: 30,
    ...fontStyles.bold,
    color: colors.text,
  },
  resultStatusPill: {
    minHeight: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  resultStatus: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.text,
  },
  resultSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  resultSummaryChip: {
    width: '48%',
    minHeight: 58,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    padding: 10,
  },
  resultSummaryLabel: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  resultSummaryValue: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  rationaleBox: {
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.md,
  },
  rationale: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  recommendedList: {
    gap: 10,
    marginBottom: spacing.md,
  },
  recommendedCard: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 10,
  },
  sourceRecommendedCard: {
    backgroundColor: colors.primarySoft,
  },
  recommendedImageWrap: {
    width: 82,
    height: 96,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  recommendedImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.primarySoft,
  },
  recommendedImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendedBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  sourceRecommendedLabel: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.accent,
    marginBottom: 6,
  },
  recommendedTitle: {
    fontSize: 15,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  recommendedMeta: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  recommendedTagPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: 8,
  },
  recommendedTags: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.text,
  },
  actionButton: {
    marginTop: spacing.sm,
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
  secondaryButtonText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  secondaryButtonDisabled: {
    opacity: 0.58,
  },
  feedbackBlock: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  feedbackTitle: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
    marginBottom: 10,
  },
  feedbackRow: {
    flexDirection: 'row',
    gap: 8,
  },
  feedbackButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackButtonActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  feedbackButtonText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  feedbackButtonTextActive: {
    color: '#fff',
  },
  feedbackMeta: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
