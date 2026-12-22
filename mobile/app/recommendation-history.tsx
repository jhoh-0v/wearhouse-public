import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import { BackButton, EmptyState, ErrorBanner, SurfaceCard, getPressedStyle } from '../src/components/ui';
import { deleteRecommendation, getClothingItems, getRecommendations, resolveBackendMediaUrl } from '../src/services/api';
import {
  getClothingCategoryLabel,
  getClothingSeasonLabel,
  getClothingStyleTagLabels,
} from '../src/services/clothing-labels';
import { formatShortDate } from '../src/services/display-formatters';
import { getApiErrorMessage } from '../src/services/error-messages';
import { getWeatherConditionLabel } from '../src/services/weather';
import { goBackOrReplace } from '../src/navigation/back';
import { preferredStyleOptions } from '../src/state/style-preference';
import type { ClothingItem, Recommendation, RecommendationStatus, RecommendationType } from '../src/services/types';
import { useConfirmationDialog } from '../src/state/confirmation-dialog-context';
import { useSession } from '../src/state/session-context';
import { colors, fontStyles, radius, spacing } from '../src/theme/tokens';

const occasionOptions = [
  { id: 'work', label: '업무' },
  { id: 'class', label: '수업' },
  { id: 'meeting', label: '미팅' },
  { id: 'date', label: '데이트' },
  { id: 'interview', label: '면접' },
  { id: 'trip', label: '여행' },
  { id: 'travel', label: '여행' },
  { id: 'exercise', label: '운동' },
  { id: 'sport', label: '운동' },
  { id: 'casual', label: '일상' },
  { id: 'daily', label: '일상' },
  { id: 'office', label: '업무' },
  { id: 'school', label: '수업' },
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
      return '숨김';
    case 'saved':
      return '저장 완료';
  }
}

function normalizeContextKey(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function prettifyUnknownContext(value: string | null | undefined) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return '미입력';
  }

  if (/[A-Za-z]/.test(trimmed) && !/[가-힣]/.test(trimmed)) {
    return '기타';
  }

  return trimmed
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getOccasionLabel(value: string | null | undefined) {
  const key = value ? normalizeContextKey(value) : '';
  return occasionOptions.find((option) => option.id === key)?.label ?? prettifyUnknownContext(value);
}

function getPreferredStyleLabel(value: string | null | undefined) {
  const key = value ? normalizeContextKey(value) : '';
  return preferredStyleOptions.find((option) => option.id === key)?.label ?? prettifyUnknownContext(value);
}

function getItemTitle(item: ClothingItem | undefined) {
  if (!item) {
    return '옷장 속 옷';
  }

  return item.title?.trim() || getClothingCategoryLabel(item.category);
}

function getImageUrl(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return resolveBackendMediaUrl(value);
}

function getWeatherSummaryLabel(recommendation: Recommendation) {
  const weatherConditionLabel = getWeatherConditionLabel(recommendation.context.weather_condition);

  if (recommendation.context.temperature_celsius == null) {
    return weatherConditionLabel || '날씨 미입력';
  }

  return `${weatherConditionLabel || '날씨'} · ${recommendation.context.temperature_celsius}°C`;
}

function getRationaleLabel(value: string | null | undefined) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return '선택한 조건에 맞는 조합을 추천했어요.';
  }

  const latinLetterCount = (trimmed.match(/[A-Za-z]/g) ?? []).length;
  const koreanLetterCount = (trimmed.match(/[가-힣]/g) ?? []).length;

  if (latinLetterCount > koreanLetterCount) {
    return '선택한 조건과 옷장 구성을 바탕으로 추천했어요.';
  }

  return trimmed;
}

export default function RecommendationHistoryScreen() {
  const router = useRouter();
  const { accessToken, isAuthenticated } = useSession();
  const { showConfirmation } = useConfirmationDialog();
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const closetById = useMemo(() => new Map(closetItems.map((item) => [item.id, item])), [closetItems]);

  const loadHistory = useCallback(async () => {
    if (!accessToken) {
      setRecommendations([]);
      setClosetItems([]);
      setLoadedOnce(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [recommendationResponse, closetResponse] = await Promise.all([
        getRecommendations(accessToken, { page: 1, page_size: 50 }),
        getClothingItems(accessToken, { page: 1, page_size: 100 }),
      ]);
      setRecommendations(recommendationResponse.items);
      setClosetItems(closetResponse.items);
      setLoadedOnce(true);
    } catch (nextError) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(nextError, '추천 기록을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && recommendations.length === 0;

  const handleDelete = async (recommendation: Recommendation) => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    const confirmed = await showConfirmation({
      title: '추천 결과를 삭제할까요?',
      body: '삭제한 추천 결과는 기록에서 다시 볼 수 없어요.',
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (!confirmed) {
      return;
    }

    setDeletingId(recommendation.id);
    setError(null);

    try {
      await deleteRecommendation(accessToken, recommendation.id);
      setRecommendations((current) => current.filter((item) => item.id !== recommendation.id));
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '추천 결과를 삭제하지 못했어요.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleVirtualTryOn = (recommendation: Recommendation) => {
    if (recommendation.recommended_item_ids.length === 0) {
      return;
    }

    router.push({
      pathname: '/virtual-fitting',
      params: { itemIds: recommendation.recommended_item_ids.join(',') },
    } as never);
  };

  if (!isAuthenticated) {
    return (
      <ScreenScrollView contentContainerStyle={styles.screen}>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/profile')} />
        <EmptyState title="로그인이 필요해요" subtitle="로그인하면 추천 기록을 볼 수 있어요." icon="lock-closed-outline" />
      </ScreenScrollView>
    );
  }

  return (
    <ScreenScrollView contentContainerStyle={styles.screen}>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/profile')} />

      <View style={styles.header}>
        <Text style={styles.eyebrow}>추천 기록</Text>
        <Text style={styles.title}>추천 기록</Text>
        <Text style={styles.subtitle}>최근 추천을 다시 보고 정리해요.</Text>
      </View>

      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>최근 추천</Text>
        {loading ? <ActivityIndicator size="small" color={colors.text} /> : <Text style={styles.sectionMeta}>{recommendations.length}개</Text>}
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {showInitialLoading ? (
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((item) => <View key={item} style={styles.skeletonCard} />)}
        </View>
      ) : null}

      {recommendations.length > 0 ? (
        <View style={styles.list}>
          {recommendations.map((recommendation) => {
            const firstItem = closetById.get(recommendation.recommended_item_ids[0]);
            const imageUrl = getImageUrl(firstItem?.image_url);
            const deleting = deletingId === recommendation.id;
            const weatherLabel = getWeatherSummaryLabel(recommendation);

            return (
              <SurfaceCard key={recommendation.id} style={styles.card} padding={spacing.md}>
                <View style={styles.cardTopRow}>
                  <View style={styles.previewWrap}>
                    {imageUrl ? (
                      <Image source={{ uri: imageUrl }} style={styles.previewImage} resizeMode="contain" />
                    ) : (
                      <View style={[styles.previewImage, styles.previewFallback]}>
                        <Ionicons name="sparkles-outline" size={20} color={colors.muted} />
                      </View>
                    )}
                  </View>

                  <View style={styles.cardCopy}>
                    <View style={styles.cardTitleRow}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{getRecommendationTypeLabel(recommendation.recommendation_type)}</Text>
                      <View style={styles.statusPill}>
                        <Text style={styles.statusText}>{getRecommendationStatusLabel(recommendation.status)}</Text>
                      </View>
                    </View>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {formatShortDate(recommendation.generated_at)} · {weatherLabel}
                    </Text>
                    <Text style={styles.contextText} numberOfLines={1}>
                      상황 {getOccasionLabel(recommendation.context.occasion)} · 스타일 {getPreferredStyleLabel(recommendation.context.preferred_style)}
                    </Text>
                  </View>
                </View>

                <View style={styles.itemStrip}>
                  {recommendation.recommended_item_ids.slice(0, 4).map((itemId) => {
                    const item = closetById.get(itemId);

                    return (
                      <View key={itemId} style={styles.itemPill}>
                        <Text style={styles.itemPillText} numberOfLines={1}>{getItemTitle(item)}</Text>
                      </View>
                    );
                  })}
                </View>

                {firstItem ? (
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {[getClothingSeasonLabel(firstItem.season), ...getClothingStyleTagLabels(firstItem.style_tags).slice(0, 2)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}

                <Text style={styles.rationale} numberOfLines={2}>{getRationaleLabel(recommendation.rationale)}</Text>

                <View style={styles.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      recommendation.recommended_item_ids.length === 0 && styles.secondaryButtonDisabled,
                      getPressedStyle(pressed),
                    ]}
                    onPress={() => handleVirtualTryOn(recommendation)}
                    disabled={recommendation.recommended_item_ids.length === 0}
                  >
                    <Ionicons name="body-outline" size={15} color={colors.text} />
                    <Text style={styles.secondaryButtonText}>피팅하기</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.deleteButton,
                      deleting && styles.deleteButtonDisabled,
                      getPressedStyle(pressed),
                    ]}
                    onPress={() => handleDelete(recommendation)}
                    disabled={deleting}
                  >
                    {deleting ? (
                      <ActivityIndicator size="small" color={colors.danger} />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={15} color={colors.danger} />
                        <Text style={styles.deleteButtonText}>삭제</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </SurfaceCard>
            );
          })}
        </View>
      ) : null}

      {!showInitialLoading && loadedOnce && !error && recommendations.length === 0 ? (
        <EmptyState title="추천 기록이 없어요" subtitle="코디 추천을 받으면 여기에 모여요." icon="sparkles-outline" />
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingBottom: spacing.xxl,
  },
  backButton: {
    marginBottom: spacing.lg,
  },
  header: {
    marginBottom: spacing.lg,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: 1.4,
    ...fontStyles.bold,
    color: colors.accent,
  },
  title: {
    marginTop: 8,
    fontSize: 25,
    lineHeight: 31,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  sectionTitleRow: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  list: {
    gap: 12,
  },
  card: {
    marginBottom: 0,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  previewWrap: {
    width: 64,
    height: 78,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSoft,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCopy: {
    flex: 1,
    minWidth: 0,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    ...fontStyles.bold,
    color: colors.text,
  },
  statusPill: {
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 10,
    lineHeight: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  cardMeta: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  contextText: {
    marginTop: 4,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSoft,
  },
  itemStrip: {
    marginTop: spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemPill: {
    maxWidth: '48%',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  itemPillText: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.text,
  },
  itemMeta: {
    marginTop: spacing.sm,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  rationale: {
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
    color: colors.text,
  },
  actionRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    minHeight: 42,
    flex: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  secondaryButtonDisabled: {
    opacity: 0.45,
  },
  secondaryButtonText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  deleteButton: {
    minHeight: 42,
    minWidth: 94,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fff7f7',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  deleteButtonDisabled: {
    opacity: 0.58,
  },
  deleteButtonText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.danger,
  },
  skeletonList: {
    gap: 12,
  },
  skeletonCard: {
    height: 178,
    borderRadius: radius.lg,
    backgroundColor: colors.line,
  },
});
