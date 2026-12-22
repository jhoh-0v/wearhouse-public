import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ActionButton,
  BackButton,
  ErrorBanner,
  getPressedStyle,
} from '../src/components/ui';
import {
  ApiError,
  createVirtualTryOnPreview,
  generateRecommendation,
  generateRecommendationFromPost,
  getClothingItems,
  getMarketplaceItem,
  getMarketplaceItems,
  submitRecommendationFeedback,
} from '../src/services/api';
import {
  getClothingCategoryLabel,
  getClothingItemDisplayTitle,
  getClothingSeasonLabel,
  getClothingStyleTagLabels,
} from '../src/services/clothing-labels';
import {
  formatCurrencyAmount,
  getMarketplaceConditionLabel,
  getMarketplaceStatusLabel,
} from '../src/services/display-formatters';
import {
  buildClothingFilterGroups,
  buildClothingFilterOptions,
  clothingItemMatchesActiveFilters,
  clothingItemMatchesSearch,
  toggleClothingFilterSelection,
} from '../src/services/clothing-filtering';
import { getApiErrorMessage } from '../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../src/services/media-url';
import {
  buildVirtualTryOnPreviewCacheKey,
  buildVirtualTryOnPreviewRequest,
  createCachedVirtualTryOnPreview,
  getVirtualTryOnPreviewCacheEntry,
} from '../src/services/virtual-tryon-preview-cache';
import { goBackOrReplace } from '../src/navigation/back';
import type {
  ClothingItem,
  FeedbackType,
  MarketplaceItem,
  MarketplaceStatus,
  Recommendation,
  RecommendationFeedback,
  RecommendationStatus,
  RecommendationType,
} from '../src/services/types';
import {
  fetchWeatherForCoordinates,
  getCurrentCoordinates,
  getWeatherConditionLabel,
  searchWeatherLocations,
  type WeatherLocationSearchResult,
  type WeatherSnapshot,
} from '../src/services/weather';
import { useSession } from '../src/state/session-context';
import { setRecommendationResultSnapshot } from '../src/state/generated-result-store';
import {
  preferredStyleOptions,
  readStoredPreferredStyle,
  writeStoredPreferredStyle,
  type PreferredStyle,
} from '../src/state/style-preference';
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
const UNAVAILABLE_MARKETPLACE_STATUSES: MarketplaceStatus[] = ['draft', 'active', 'reserved', 'sold'];
const RECOMMENDATION_CLOSET_PAGE_SIZE = 100;
type WeatherSelectionMode = 'current' | 'custom';
type TryOnPreviewPrefetchState = {
  key: string;
  status: 'pending' | 'ready';
} | null;

function getItemLabel(item: ClothingItem | undefined) {
  if (!item) {
    return '찾을 수 없는 옷';
  }

  return getClothingItemDisplayTitle(item);
}

function getWeatherErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.code === 'SERVICE_UNAVAILABLE') {
    return '날씨를 불러오지 못했어요. 날씨 없이 추천해요.';
  }

  return getApiErrorMessage(error, '날씨를 불러오지 못했어요. 날씨 없이 추천해요.');
}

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

async function getAllRecommendationClothingItems(accessToken: string) {
  const firstPage = await getClothingItems(accessToken, {
    page: 1,
    page_size: RECOMMENDATION_CLOSET_PAGE_SIZE,
  });
  const totalPages = firstPage.pagination.total_pages;

  if (totalPages <= 1) {
    return firstPage.items;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      getClothingItems(accessToken, {
        page: index + 2,
        page_size: RECOMMENDATION_CLOSET_PAGE_SIZE,
      })
    )
  );

  return [firstPage, ...remainingPages].flatMap((response) => response.items);
}

export default function RecommendationScreen() {
  const router = useRouter();
  const {
    sourcePostId: sourcePostIdParam,
    sourceMarketplaceItemId: sourceMarketplaceItemIdParam,
  } = useLocalSearchParams<{
    sourcePostId?: string | string[];
    sourceMarketplaceItemId?: string | string[];
  }>();
  const sourcePostId = Array.isArray(sourcePostIdParam) ? sourcePostIdParam[0] : sourcePostIdParam;
  const rawSourceMarketplaceItemId = Array.isArray(sourceMarketplaceItemIdParam)
    ? sourceMarketplaceItemIdParam[0]
    : sourceMarketplaceItemIdParam;
  const sourceMarketplaceItemId = sourcePostId ? undefined : rawSourceMarketplaceItemId;
  const { accessToken, isAuthenticated, user } = useSession();
  const [selectedOccasion, setSelectedOccasion] = useState('work');
  const [selectedPreferredStyle, setSelectedPreferredStyle] = useState<PreferredStyle | null>(() =>
    readStoredPreferredStyle()
  );
  const [excludedItemIds, setExcludedItemIds] = useState<string[]>([]);
  const [activeExcludeFilterIds, setActiveExcludeFilterIds] = useState<string[]>([]);
  const [excludeSearchQuery, setExcludeSearchQuery] = useState('');
  const [excludeFilterSheetVisible, setExcludeFilterSheetVisible] = useState(false);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [feedback, setFeedback] = useState<RecommendationFeedback | null>(null);
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [sourceMarketplaceItem, setSourceMarketplaceItem] = useState<MarketplaceItem | null>(null);
  const [sourceMarketplaceImageUri, setSourceMarketplaceImageUri] = useState<string | null>(null);
  const [sourceMarketplacePending, setSourceMarketplacePending] = useState(false);
  const [imageUriByItemId, setImageUriByItemId] = useState<Record<string, string>>({});
  const [unavailableListingClothingItemIds, setUnavailableListingClothingItemIds] = useState<string[]>([]);
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherSnapshot | null>(null);
  const [weatherPending, setWeatherPending] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherSelectionMode, setWeatherSelectionMode] = useState<WeatherSelectionMode>('current');
  const [weatherSearchQuery, setWeatherSearchQuery] = useState('');
  const [weatherSearchResults, setWeatherSearchResults] = useState<WeatherLocationSearchResult[]>([]);
  const [weatherSearchPending, setWeatherSearchPending] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState<FeedbackType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tryOnPreviewPrefetch, setTryOnPreviewPrefetch] = useState<TryOnPreviewPrefetchState>(null);

  useEffect(() => {
    if (!accessToken) {
      setClosetItems([]);
      setImageUriByItemId({});
      setUnavailableListingClothingItemIds([]);
      return;
    }

    let cancelled = false;

    const loadClosetItems = async () => {
      try {
        const clothingItems = await getAllRecommendationClothingItems(accessToken);
        const imageUriEntries = await Promise.all(
          clothingItems.map(async (item) => {
            try {
              const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
              return imageUri ? ([item.id, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        );
        let nextUnavailableListingClothingItemIds: string[] = [];

        if (user?.id) {
          try {
            const listingResponses = await Promise.all(
              UNAVAILABLE_MARKETPLACE_STATUSES.map((status) =>
                getMarketplaceItems(accessToken, {
                  page: 1,
                  page_size: 100,
                  seller_user_id: user.id,
                  status,
                })
              )
            );
            nextUnavailableListingClothingItemIds = Array.from(
              new Set(listingResponses.flatMap((listingResponse) => listingResponse.items.map((item) => item.clothing_item_id)))
            );
          } catch {
            nextUnavailableListingClothingItemIds = [];
          }
        }

        if (!cancelled) {
          setClosetItems(clothingItems);
          setImageUriByItemId(
            Object.fromEntries(
              imageUriEntries.filter((entry): entry is readonly [string, string] => entry !== null)
            )
          );
          setUnavailableListingClothingItemIds(nextUnavailableListingClothingItemIds);
        }
      } catch {
        if (!cancelled) {
          setClosetItems([]);
          setImageUriByItemId({});
          setUnavailableListingClothingItemIds([]);
        }
      }
    };

    void loadClosetItems();

    return () => {
      cancelled = true;
    };
  }, [accessToken, user?.id]);

  useEffect(() => {
    if (!accessToken || !sourceMarketplaceItemId) {
      setSourceMarketplaceItem(null);
      setSourceMarketplaceImageUri(null);
      setSourceMarketplacePending(false);
      return;
    }

    let cancelled = false;

    const loadSourceMarketplaceItem = async () => {
      setSourceMarketplacePending(true);
      setError(null);

      try {
        const response = await getMarketplaceItem(accessToken, sourceMarketplaceItemId);
        const imageUri = await resolveRenderableMediaUrl(accessToken, response.data.image_url);

        if (!cancelled) {
          setSourceMarketplaceItem(response.data);
          setSourceMarketplaceImageUri(imageUri);
        }
      } catch (error) {
        if (!cancelled) {
          setSourceMarketplaceItem(null);
          setSourceMarketplaceImageUri(null);
          setError(getApiErrorMessage(error, '마켓 상품을 불러오지 못했어요.'));
        }
      } finally {
        if (!cancelled) {
          setSourceMarketplacePending(false);
        }
      }
    };

    void loadSourceMarketplaceItem();

    return () => {
      cancelled = true;
    };
  }, [accessToken, sourceMarketplaceItemId]);

  useEffect(() => {
    if (!accessToken) {
      setWeatherSnapshot(null);
      setWeatherError(null);
      return;
    }

    let cancelled = false;

    const loadCurrentWeather = async () => {
      setWeatherPending(true);
      setWeatherError(null);

      try {
        const coordinates = await getCurrentCoordinates();
        const snapshot = await fetchWeatherForCoordinates(
          accessToken,
          coordinates.latitude,
          coordinates.longitude,
          coordinates.locationLabel
        );

        if (!cancelled) {
          setWeatherSnapshot(snapshot);
        }
      } catch (nextError) {
        if (!cancelled) {
          setWeatherSnapshot(null);
          setWeatherError(getWeatherErrorMessage(nextError));
        }
      } finally {
        if (!cancelled) {
          setWeatherPending(false);
        }
      }
    };

    void loadCurrentWeather();

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  const closetById = useMemo(
    () => new Map(closetItems.map((item) => [item.id, item])),
    [closetItems]
  );

  const recommendedItemIds = recommendation?.recommended_item_ids ?? [];
  const recommendationSummaryChips = useMemo(() => {
    if (!recommendation) {
      return [];
    }

    const temperatureLabel = recommendation.context.temperature_celsius == null
      ? '기온 없음'
      : `${recommendation.context.temperature_celsius}°C`;

    return [
      {
        label: '유형',
        value: getRecommendationTypeLabel(recommendation.recommendation_type),
      },
      {
        label: '상황',
        value: getOccasionLabel(recommendation.context.occasion),
      },
      {
        label: '스타일',
        value: getPreferredStyleLabel(recommendation.context.preferred_style),
      },
      {
        label: '날씨',
        value: `${getWeatherConditionLabel(recommendation.context.weather_condition)} · ${temperatureLabel}`,
      },
    ];
  }, [recommendation]);
  const unavailableListingClothingItemIdSet = useMemo(
    () => new Set(unavailableListingClothingItemIds),
    [unavailableListingClothingItemIds]
  );
  const selectableClosetItems = useMemo(
    () => closetItems.filter((item) => !unavailableListingClothingItemIdSet.has(item.id)),
    [unavailableListingClothingItemIdSet, closetItems]
  );
  const excludeFilterOptions = useMemo(
    () => buildClothingFilterOptions(selectableClosetItems),
    [selectableClosetItems]
  );
  const excludeFilterGroups = useMemo(
    () => buildClothingFilterGroups(excludeFilterOptions),
    [excludeFilterOptions]
  );
  const availableExcludeFilterIds = useMemo(
    () => new Set(excludeFilterOptions.map((option) => option.id)),
    [excludeFilterOptions]
  );
  const activeExcludeFilterIdSet = useMemo(
    () => new Set(activeExcludeFilterIds),
    [activeExcludeFilterIds]
  );
  const activeExcludeFilterOptions = useMemo(
    () => excludeFilterOptions.filter((option) => activeExcludeFilterIdSet.has(option.id)),
    [activeExcludeFilterIdSet, excludeFilterOptions]
  );
  const filteredSelectableClosetItems = useMemo(() => {
    return selectableClosetItems.filter(
      (item) =>
        clothingItemMatchesActiveFilters(item, activeExcludeFilterIdSet, activeExcludeFilterIds.length) &&
        clothingItemMatchesSearch(item, excludeSearchQuery)
    );
  }, [activeExcludeFilterIdSet, activeExcludeFilterIds.length, excludeSearchQuery, selectableClosetItems]);
  const requestExcludedItemIds = useMemo(
    () => Array.from(new Set([...excludedItemIds, ...unavailableListingClothingItemIds])),
    [excludedItemIds, unavailableListingClothingItemIds]
  );
  const recommendableItemCount = selectableClosetItems.filter((item) => !excludedItemIds.includes(item.id)).length;
  const tryOnPreviewStatus = tryOnPreviewPrefetch?.status ?? 'idle';
  const virtualTryOnButtonTitle =
    tryOnPreviewStatus === 'ready'
      ? '가상 피팅 보기'
      : tryOnPreviewStatus === 'pending'
        ? '피팅 준비 중'
        : '이 코디로 가상 피팅하기';

  useEffect(() => {
    setActiveExcludeFilterIds((current) =>
      current.filter((filterId) => availableExcludeFilterIds.has(filterId))
    );
  }, [availableExcludeFilterIds]);

  const handleToggleExcludedItem = (itemId: string) => {
    setExcludedItemIds((current) =>
      current.includes(itemId) ? current.filter((value) => value !== itemId) : [...current, itemId]
    );
  };

  const handleToggleExcludeFilter = (filterId: string) => {
    setActiveExcludeFilterIds((current) => toggleClothingFilterSelection(current, filterId));
  };

  const handleSelectPreferredStyle = (value: PreferredStyle | null) => {
    setSelectedPreferredStyle(value);
    writeStoredPreferredStyle(value);
  };

  const handleRetryCurrentWeather = async () => {
    if (!accessToken) {
      setWeatherError('로그인 후 날씨를 불러와요.');
      return;
    }

    setWeatherPending(true);
    setWeatherError(null);
    setWeatherSelectionMode('current');

    try {
      const coordinates = await getCurrentCoordinates();
      const snapshot = await fetchWeatherForCoordinates(
        accessToken,
        coordinates.latitude,
        coordinates.longitude,
        coordinates.locationLabel
      );
      setWeatherSnapshot(snapshot);
      setWeatherSearchQuery('');
      setWeatherSearchResults([]);
    } catch (nextError) {
      setWeatherSnapshot(null);
      setWeatherError(getWeatherErrorMessage(nextError));
    } finally {
      setWeatherPending(false);
    }
  };

  const handleSearchWeatherLocations = async () => {
    if (!accessToken) {
      setWeatherError('로그인 후 지역 날씨를 검색해요.');
      return;
    }

    if (weatherSearchQuery.trim().length < 2) {
      setWeatherError('지역명은 2글자 이상 입력해 주세요.');
      return;
    }

    setWeatherSearchPending(true);
    setWeatherError(null);
    setWeatherSelectionMode('custom');

    try {
      const results = await searchWeatherLocations(accessToken, weatherSearchQuery);
      setWeatherSearchResults(results);
      if (results.length === 0) {
        setWeatherError('검색된 지역이 없어요.');
      }
    } catch (nextError) {
      setWeatherSearchResults([]);
      setWeatherError(getWeatherErrorMessage(nextError));
    } finally {
      setWeatherSearchPending(false);
    }
  };

  const handleSelectWeatherLocation = async (location: WeatherLocationSearchResult) => {
    if (!accessToken) {
      setWeatherError('로그인 후 지역 날씨를 선택해요.');
      return;
    }

    setWeatherPending(true);
    setWeatherError(null);

    try {
      const snapshot = await fetchWeatherForCoordinates(
        accessToken,
        location.latitude,
        location.longitude,
        location.label
      );
      setWeatherSnapshot(snapshot);
      setWeatherSearchQuery(location.label);
      setWeatherSearchResults([]);
      setWeatherSelectionMode('custom');
    } catch (nextError) {
      setWeatherSnapshot(null);
      setWeatherError(getWeatherErrorMessage(nextError));
    } finally {
      setWeatherPending(false);
    }
  };

  const startVirtualTryOnPrefetch = (nextRecommendation: Recommendation) => {
    if (!accessToken || !user?.id || nextRecommendation.recommended_item_ids.length === 0) {
      setTryOnPreviewPrefetch(null);
      return;
    }

    const marketplaceItemId =
      nextRecommendation.context.source_marketplace_item_id ?? sourceMarketplaceItemId ?? null;
    const cacheInput = {
      userId: user.id,
      clothingItemIds: nextRecommendation.recommended_item_ids,
      marketplaceItemId,
      sourceOutfitId: nextRecommendation.context.source_outfit_id,
    };
    const cacheKey = buildVirtualTryOnPreviewCacheKey(cacheInput);
    const previewRequest = buildVirtualTryOnPreviewRequest(cacheInput);

    if (!cacheKey || !previewRequest) {
      setTryOnPreviewPrefetch(null);
      return;
    }

    const cachedPreview = getVirtualTryOnPreviewCacheEntry(cacheKey);

    if (cachedPreview?.status === 'ready') {
      setTryOnPreviewPrefetch({ key: cacheKey, status: 'ready' });
      return;
    }

    setTryOnPreviewPrefetch({ key: cacheKey, status: 'pending' });

    void createCachedVirtualTryOnPreview(cacheKey, async () => {
      const response = await createVirtualTryOnPreview(accessToken, previewRequest);
      return response.data;
    })
      .then(() => {
        setTryOnPreviewPrefetch((current) =>
          current?.key === cacheKey ? { key: cacheKey, status: 'ready' } : current
        );
      })
      .catch(() => {
        setTryOnPreviewPrefetch((current) => (current?.key === cacheKey ? null : current));
      });
  };

  const handleGenerate = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    const minimumRecommendableItemCount = sourceMarketplaceItemId ? 1 : 2;
    if (recommendableItemCount < minimumRecommendableItemCount) {
      setError(
        sourceMarketplaceItemId
          ? '이 상품과 맞출 옷이 1개 이상 필요해요.'
          : '추천받으려면 입을 수 있는 옷이 2개 이상 필요해요.'
      );
      return;
    }

    setPending(true);
    setError(null);
    setTryOnPreviewPrefetch(null);

    try {
      const requestBody = {
        occasion: selectedOccasion,
        weather_condition: weatherSnapshot?.weatherCondition,
        temperature_celsius: weatherSnapshot?.temperatureCelsius,
        preferred_style: selectedPreferredStyle ?? undefined,
        excluded_item_ids: requestExcludedItemIds.length > 0 ? requestExcludedItemIds : undefined,
      };
      const response = sourcePostId
        ? await generateRecommendationFromPost(accessToken, {
            source_post_id: sourcePostId,
            ...requestBody,
          })
        : await generateRecommendation(accessToken, {
            ...requestBody,
            source_marketplace_item_id: sourceMarketplaceItemId ?? undefined,
          });

      setRecommendation(null);
      setFeedback(null);
      startVirtualTryOnPrefetch(response.data);
      const marketplaceItemId =
        response.data.context.source_marketplace_item_id ?? sourceMarketplaceItemId ?? null;
      const tryOnPreviewCacheKey = buildVirtualTryOnPreviewCacheKey({
        userId: user?.id,
        clothingItemIds: response.data.recommended_item_ids,
        marketplaceItemId,
        sourceOutfitId: response.data.context.source_outfit_id,
      });
      setRecommendationResultSnapshot({
        recommendation: response.data,
        closetItems,
        imageUriByItemId,
        sourceMarketplaceItem,
        sourceMarketplaceImageUri,
        tryOnPreviewCacheKey,
      });
      router.push('/recommendation-result');
    } catch (error) {
      setError(getApiErrorMessage(error, '추천을 만들지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  const handleSubmitFeedback = async (feedbackType: FeedbackType) => {
    if (!accessToken || !recommendation) {
      setError('추천을 받은 뒤 피드백을 남겨 주세요.');
      return;
    }

    setFeedbackPending(feedbackType);
    setError(null);

    try {
      const response = await submitRecommendationFeedback(accessToken, recommendation.id, feedbackType);
      setFeedback(response.data);
    } catch (error) {
      setError(getApiErrorMessage(error, '추천 피드백을 저장하지 못했어요.'));
    } finally {
      setFeedbackPending(null);
    }
  };

  const handleOpenVirtualTryOn = () => {
    if (!recommendation || recommendedItemIds.length === 0) {
      return;
    }

    const marketplaceItemId =
      recommendation.context.source_marketplace_item_id ?? sourceMarketplaceItemId ?? undefined;
    const previewCacheKey =
      tryOnPreviewPrefetch?.key ??
      buildVirtualTryOnPreviewCacheKey({
        userId: user?.id,
        clothingItemIds: recommendedItemIds,
        marketplaceItemId,
        sourceOutfitId: recommendation.context.source_outfit_id,
      }) ??
      undefined;

    router.push({
      pathname: '/virtual-fitting',
      params: {
        itemIds: recommendedItemIds.join(','),
        sourceOutfitId: recommendation.context.source_outfit_id ?? undefined,
        marketplaceItemId,
        previewCacheKey,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/outfits')} />

        <View style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>코디 추천</Text>
          <Text style={styles.heroTitle}>
            {sourceMarketplaceItemId ? '이 상품에 어울리는 코디를 찾아요.' : '오늘 입을 코디를 찾아요.'}
          </Text>
          <Text style={styles.heroDesc}>
            {sourceMarketplaceItemId
              ? '마켓 상품을 기준으로 내 옷장 속 옷을 조합해요.'
              : '분위기와 제외할 옷을 고르면 어울리는 조합을 찾아드려요.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.historyButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/recommendation-history')}
          >
            <Ionicons name="time-outline" size={16} color={colors.text} />
            <Text style={styles.historyButtonText}>추천 기록</Text>
          </Pressable>
        </View>

        {!isAuthenticated ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>로그인이 필요해요</Text>
            <Text style={styles.noticeText}>로그인 후 코디를 추천받을 수 있어요.</Text>
          </View>
        ) : null}

        {sourceMarketplaceItemId ? (
          <View style={styles.sourceMarketplaceCard}>
            <View style={styles.sourceMarketplaceImageWrap}>
              {sourceMarketplaceImageUri ? (
                <Image
                  source={{ uri: sourceMarketplaceImageUri }}
                  style={styles.sourceMarketplaceImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.sourceMarketplaceImage, styles.sourceMarketplaceImageFallback]}>
                  {sourceMarketplacePending ? (
                    <ActivityIndicator size="small" color={colors.text} />
                  ) : (
                    <Ionicons name="image-outline" size={18} color={colors.muted} />
                  )}
                </View>
              )}
            </View>
            <View style={styles.sourceMarketplaceBody}>
              <Text style={styles.sourceMarketplaceLabel}>기준 마켓 상품</Text>
              <Text style={styles.sourceMarketplaceTitle} numberOfLines={2}>
                {sourceMarketplaceItem?.title ?? '상품 확인 중'}
              </Text>
              {sourceMarketplaceItem ? (
                <View style={styles.sourceMarketplaceMetaRow}>
                  <Text style={styles.sourceMarketplacePrice}>
                    {formatCurrencyAmount(sourceMarketplaceItem.price, sourceMarketplaceItem.currency)}
                  </Text>
                  <Text style={styles.sourceMarketplaceDivider}>·</Text>
                  <Text style={styles.sourceMarketplaceInlineMeta}>
                    {getMarketplaceConditionLabel(sourceMarketplaceItem.condition)}
                  </Text>
                  {sourceMarketplaceItem.category ? (
                    <>
                      <Text style={styles.sourceMarketplaceDivider}>·</Text>
                      <Text style={styles.sourceMarketplaceInlineMeta}>
                        {getClothingCategoryLabel(sourceMarketplaceItem.category)}
                      </Text>
                    </>
                  ) : null}
                  <Text style={styles.sourceMarketplaceDivider}>·</Text>
                  <Text style={styles.sourceMarketplaceInlineMeta}>
                    {getMarketplaceStatusLabel(sourceMarketplaceItem.status)}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.sourceMarketplaceMeta}>내 옷장에서 어울리는 옷을 골라드려요.</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="기준 마켓 상품으로 가상 피팅 열기"
                style={({ pressed }) => [styles.sourceMarketplaceTryOnButton, getPressedStyle(pressed, sourceMarketplacePending)]}
                disabled={sourceMarketplacePending}
                onPress={() =>
                  router.push({
                    pathname: '/virtual-fitting',
                    params: { marketplaceItemId: sourceMarketplaceItemId },
                  })
                }
              >
                <Ionicons name="scan-outline" size={14} color={colors.text} />
                <Text style={styles.sourceMarketplaceTryOnText}>이 상품만 피팅</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>추천 조건</Text>
          <View style={styles.chipWrap}>
            {occasions.map((occasion) => {
              const active = occasion.id === selectedOccasion;

              return (
                <Pressable
                  key={occasion.id}
                  style={({ pressed }) => [styles.chip, active && styles.chipActive, getPressedStyle(pressed)]}
                  onPress={() => setSelectedOccasion(occasion.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {occasion.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.helperText}>선호 스타일</Text>
          <View style={styles.chipWrap}>
            <Pressable
              style={({ pressed }) => [styles.chip, selectedPreferredStyle === null && styles.chipActive, getPressedStyle(pressed)]}
              onPress={() => handleSelectPreferredStyle(null)}
            >
              <Text style={[styles.chipText, selectedPreferredStyle === null && styles.chipTextActive]}>
                미입력
              </Text>
            </Pressable>
            {preferredStyleOptions.map((styleOption) => {
              const active = styleOption.id === selectedPreferredStyle;

              return (
                <Pressable
                  key={styleOption.id}
                  style={({ pressed }) => [styles.chip, active && styles.chipActive, getPressedStyle(pressed)]}
                  onPress={() => handleSelectPreferredStyle(styleOption.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {styleOption.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.helperText}>날씨</Text>
          <View style={styles.weatherBox}>
            <View style={styles.weatherHeader}>
              <View style={styles.weatherTitleGroup}>
                <Text style={styles.weatherTitle}>추천에 반영할 날씨</Text>
                <Text style={styles.weatherDescription}>
                  내 위치나 선택한 지역의 날씨를 반영해요.
                </Text>
              </View>
              {weatherPending ? <ActivityIndicator size="small" color={colors.text} /> : null}
            </View>
            <View style={styles.weatherStatusCard}>
              <View style={styles.weatherStatusIcon}>
                <Ionicons name="partly-sunny-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.weatherStatusCopy}>
                <Text style={styles.weatherStatusLabel}>
                  {weatherSelectionMode === 'current' ? '현재 위치 기준' : '선택한 지역 기준'}
                </Text>
                <Text style={styles.weatherStatusValue} numberOfLines={1}>
                  {weatherPending
                    ? '날씨 확인 중'
                    : weatherSnapshot
                      ? `${weatherSnapshot.locationLabel} · ${getWeatherConditionLabel(
                          weatherSnapshot.weatherCondition
                        )} · ${weatherSnapshot.temperatureCelsius}°C`
                      : '날씨 정보가 없어요'}
                </Text>
              </View>
            </View>
            <View style={styles.weatherModeRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.weatherModeButton,
                  weatherSelectionMode === 'current' && styles.weatherModeButtonActive,
                  getPressedStyle(pressed, weatherPending),
                ]}
                onPress={() => void handleRetryCurrentWeather()}
                disabled={weatherPending}
              >
                <Ionicons
                  name="navigate-outline"
                  size={15}
                  color={weatherSelectionMode === 'current' ? '#fff' : colors.text}
                />
                <Text
                  style={[
                    styles.weatherModeButtonText,
                    weatherSelectionMode === 'current' && styles.weatherModeButtonTextActive,
                  ]}
                >
                  내 위치 사용
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.weatherModeButton,
                  weatherSelectionMode === 'custom' && styles.weatherModeButtonActive,
                  getPressedStyle(pressed),
                ]}
                onPress={() => {
                  setWeatherSelectionMode('custom');
                  setWeatherError(null);
                }}
              >
                <Ionicons
                  name="search-outline"
                  size={15}
                  color={weatherSelectionMode === 'custom' ? '#fff' : colors.text}
                />
                <Text
                  style={[
                    styles.weatherModeButtonText,
                    weatherSelectionMode === 'custom' && styles.weatherModeButtonTextActive,
                  ]}
                >
                  다른 위치 선택
                </Text>
              </Pressable>
            </View>
            {weatherError ? <Text style={styles.weatherErrorText}>{weatherError}</Text> : null}
            {weatherSelectionMode === 'custom' ? (
              <>
                <View style={styles.weatherSearchRow}>
                  <TextInput
                    style={styles.weatherSearchInput}
                    value={weatherSearchQuery}
                    onChangeText={setWeatherSearchQuery}
                    placeholder="예: 서울, 부산, Tokyo"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    returnKeyType="search"
                    onSubmitEditing={() => void handleSearchWeatherLocations()}
                  />
                  <Pressable
                    style={[
                      styles.weatherSearchButton,
                      weatherSearchPending && styles.weatherSearchButtonDisabled,
                    ]}
                    onPress={() => void handleSearchWeatherLocations()}
                    disabled={weatherSearchPending}
                  >
                    {weatherSearchPending ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.weatherSearchButtonText}>검색</Text>
                    )}
                  </Pressable>
                </View>
                {weatherSearchResults.length > 0 ? (
                  <View style={styles.weatherResultList}>
                    {weatherSearchResults.map((location) => (
                      <Pressable
                        key={location.id}
                        style={({ pressed }) => [
                          styles.weatherResultButton,
                          weatherSnapshot?.locationLabel === location.label && styles.weatherResultButtonActive,
                          getPressedStyle(pressed, weatherPending),
                        ]}
                        onPress={() => void handleSelectWeatherLocation(location)}
                        disabled={weatherPending}
                      >
                        <View style={styles.weatherResultCopy}>
                          <Text style={styles.weatherResultText} numberOfLines={1}>{location.label}</Text>
                          <Text style={styles.weatherResultMeta}>이 지역 날씨로 추천받기</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.weatherSearchHint}>지역명을 검색하고 결과를 선택해 주세요.</Text>
                )}
              </>
            ) : null}
          </View>

          <ActionButton
            title={pending ? '추천 중' : '추천받기'}
            loading={pending}
            icon="sparkles-outline"
            onPress={() => void handleGenerate()}
            disabled={pending}
          />

          {error ? <ErrorBanner message={error} /> : null}

          {selectableClosetItems.length > 0 ? (
            <>
              <View style={styles.excludedHeaderRow}>
                <View style={styles.excludedHeaderCopy}>
                  <Text style={styles.helperText}>이번 추천에서 제외할 옷</Text>
                  <Text style={styles.excludedSummaryText}>
                    {filteredSelectableClosetItems.length}개 표시 · {excludedItemIds.length}개 제외
                  </Text>
                </View>
                <Pressable
                  style={[
                    styles.filterButton,
                    activeExcludeFilterIds.length > 0 && styles.filterButtonActive,
                  ]}
                  onPress={() => setExcludeFilterSheetVisible(true)}
                  disabled={excludeFilterOptions.length === 0}
                >
                  <Ionicons
                    name="filter-outline"
                    size={16}
                    color={activeExcludeFilterIds.length > 0 ? '#fff' : colors.text}
                  />
                  <Text
                    style={[
                      styles.filterButtonText,
                      activeExcludeFilterIds.length > 0 && styles.filterButtonTextActive,
                    ]}
                  >
                    필터{activeExcludeFilterIds.length > 0 ? ` ${activeExcludeFilterIds.length}` : ''}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={17} color={colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  value={excludeSearchQuery}
                  onChangeText={setExcludeSearchQuery}
                  placeholder="이름이나 태그로 검색"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  returnKeyType="search"
                />
                {excludeSearchQuery.trim().length > 0 ? (
                  <Pressable
                    accessibilityLabel="제외할 옷 검색어 지우기"
                    style={styles.searchClearButton}
                    onPress={() => setExcludeSearchQuery('')}
                  >
                    <Ionicons name="close" size={15} color={colors.text} />
                  </Pressable>
                ) : null}
              </View>

              {activeExcludeFilterOptions.length > 0 ? (
                <View style={styles.activeFilterWrap}>
                  {activeExcludeFilterOptions.map((option) => (
                    <Pressable
                      key={option.id}
                      style={styles.activeFilterChip}
                      onPress={() => handleToggleExcludeFilter(option.id)}
                    >
                      <Text style={styles.activeFilterText}>{option.label}</Text>
                      <Ionicons name="close" size={13} color={colors.text} />
                    </Pressable>
                  ))}
                  <Pressable
                    style={styles.clearFilterButton}
                    onPress={() => setActiveExcludeFilterIds([])}
                  >
                    <Text style={styles.clearFilterText}>초기화</Text>
                  </Pressable>
                </View>
              ) : null}

              {filteredSelectableClosetItems.length > 0 ? (
                <View style={styles.excludedGrid}>
                  {filteredSelectableClosetItems.map((item) => {
                    const active = excludedItemIds.includes(item.id);
                    const imageUri = imageUriByItemId[item.id];

                    return (
                      <Pressable
                        key={item.id}
                        style={[styles.excludedCard, active && styles.excludedCardActive]}
                        onPress={() => handleToggleExcludedItem(item.id)}
                      >
                        {imageUri ? (
                          <Image source={{ uri: imageUri }} style={styles.excludedImage} resizeMode="contain" />
                        ) : (
                          <View style={[styles.excludedImage, styles.excludedImageFallback]}>
                            <Ionicons name="shirt-outline" size={22} color={colors.muted} />
                          </View>
                        )}
                        <View style={styles.excludedCardBody}>
                          <Text style={[styles.excludedTitle, active && styles.excludedTitleActive]} numberOfLines={2}>
                            {getItemLabel(item)}
                          </Text>
                        </View>
                        <Ionicons
                          style={styles.excludedCheckIcon}
                          name={active ? 'checkmark-circle' : 'ellipse-outline'}
                          size={18}
                          color={active ? colors.text : colors.muted}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.noticeCard}>
                  <Text style={styles.noticeTitle}>필터에 맞는 옷이 없어요</Text>
                  <Text style={styles.noticeText}>필터나 검색어를 바꿔보세요.</Text>
                </View>
              )}
            </>
          ) : (
            <View style={styles.noticeCard}>
              <Text style={styles.noticeTitle}>추천할 옷이 필요해요</Text>
              <Text style={styles.noticeText}>
                옷장에 옷을 먼저 추가해 주세요. 마켓에 등록한 옷은 추천에서 제외돼요.
              </Text>
            </View>
          )}
        </View>

        {recommendation ? (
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
              {recommendationSummaryChips.map((chip) => (
                <View key={chip.label} style={styles.resultSummaryChip}>
                  <Text style={styles.resultSummaryLabel}>{chip.label}</Text>
                  <Text style={styles.resultSummaryValue} numberOfLines={1}>{chip.value}</Text>
                </View>
              ))}
            </View>

            <View style={styles.rationaleBox}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <Text style={styles.rationale}>
                {sourceMarketplaceItemId
                  ? '마켓 상품에 맞춰 내 옷장 조합을 추천했어요.'
                  : '선택한 조건에 맞는 조합을 추천했어요.'}
              </Text>
            </View>

            <View style={styles.recommendedList}>
              {sourceMarketplaceItemId ? (
                <View style={[styles.recommendedCard, styles.sourceRecommendedCard]}>
                  <View style={styles.recommendedImageWrap}>
                    {sourceMarketplaceImageUri ? (
                      <Image
                        source={{ uri: sourceMarketplaceImageUri }}
                        style={styles.recommendedImage}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={[styles.recommendedImage, styles.recommendedImageFallback]}>
                        <Ionicons name="image-outline" size={18} color={colors.muted} />
                      </View>
                    )}
                  </View>
                  <View style={styles.recommendedBody}>
                    <Text style={styles.sourceRecommendedLabel}>마켓 상품</Text>
                    <Text style={styles.recommendedTitle} numberOfLines={2}>
                      {sourceMarketplaceItem?.title ?? '기준 상품'}
                    </Text>
                  </View>
                </View>
              ) : null}
              {recommendedItemIds.map((itemId) => {
                const item = closetById.get(itemId);

                return (
                  <View key={itemId} style={styles.recommendedCard}>
                    <View style={styles.recommendedImageWrap}>
                      {imageUriByItemId[itemId] ? (
                        <Image
                          source={{ uri: imageUriByItemId[itemId] }}
                          style={styles.recommendedImage}
                          resizeMode="contain"
                        />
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

            <Pressable
              style={[styles.secondaryButton, recommendedItemIds.length === 0 && styles.secondaryButtonDisabled]}
              onPress={handleOpenVirtualTryOn}
              disabled={recommendedItemIds.length === 0}
            >
              {tryOnPreviewStatus === 'pending' ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Ionicons
                  name={tryOnPreviewStatus === 'ready' ? 'image-outline' : 'sparkles-outline'}
                  size={16}
                  color={colors.text}
                />
              )}
              <Text style={styles.secondaryButtonText}>{virtualTryOnButtonTitle}</Text>
            </Pressable>
            {tryOnPreviewStatus !== 'idle' ? (
              <Text style={styles.virtualTryOnPrefetchText}>
                {tryOnPreviewStatus === 'ready'
                  ? '준비된 미리보기를 바로 볼 수 있어요.'
                  : '가상 피팅 미리보기를 준비하고 있어요.'}
              </Text>
            ) : null}

            <Pressable
              style={[styles.retryButton, pending && styles.secondaryButtonDisabled]}
              onPress={() => void handleGenerate()}
              disabled={pending}
            >
              {pending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="refresh" size={16} color="#fff" />
              )}
              <Text style={styles.retryButtonText}>{pending ? '다시 추천 중' : '다시 추천'}</Text>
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
                <Text style={styles.feedbackMeta}>
                  피드백 {getFeedbackTypeLabel(feedback.feedback_type)} · {new Date(feedback.created_at).toLocaleString('ko-KR')}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>다음 단계</Text>
          <Text style={styles.noticeText}>
            추천을 받으면 바로 가상 피팅으로 확인할 수 있어요.
          </Text>
        </View>
      </ScrollView>

      <Modal
        transparent
        visible={excludeFilterSheetVisible}
        animationType="slide"
        onRequestClose={() => setExcludeFilterSheetVisible(false)}
      >
        <View style={styles.filterModalRoot}>
          <Pressable
            style={styles.filterModalBackdrop}
            onPress={() => setExcludeFilterSheetVisible(false)}
          />
          <View style={styles.filterSheet}>
            <View style={styles.filterHandle} />
            <View style={styles.filterSheetHeader}>
              <View>
                <Text style={styles.filterSheetTitle}>제외할 옷 필터</Text>
                <Text style={styles.filterSheetSubtitle}>제외할 옷을 빠르게 찾아요.</Text>
              </View>
              <Pressable
                style={styles.filterResetButton}
                onPress={() => setActiveExcludeFilterIds([])}
                disabled={activeExcludeFilterIds.length === 0}
              >
                <Text style={styles.filterResetText}>초기화</Text>
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.filterGroupList}
            >
              {excludeFilterGroups.map((group) => (
                <View key={group.label} style={styles.filterGroup}>
                  <Text style={styles.filterGroupTitle}>{group.label}</Text>
                  <View style={styles.filterChipWrap}>
                    {group.options.map((option) => {
                      const active = activeExcludeFilterIdSet.has(option.id);

                      return (
                        <Pressable
                          key={option.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => handleToggleExcludeFilter(option.id)}
                        >
                          {option.swatch ? (
                            <View
                              style={[
                                styles.filterSwatch,
                                {
                                  backgroundColor: option.swatch,
                                  borderColor: option.swatchBorderColor ?? 'rgba(17, 24, 39, 0.16)',
                                },
                                active && styles.filterSwatchActive,
                              ]}
                            />
                          ) : null}
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                            {option.label}
                          </Text>
                          <Text style={[styles.filterChipCount, active && styles.filterChipCountActive]}>
                            {option.count}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>

            <Pressable
              style={styles.filterDoneButton}
              onPress={() => setExcludeFilterSheetVisible(false)}
            >
              <Text style={styles.filterDoneText}>적용</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, paddingBottom: 40 },
  backButton: {
    marginBottom: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    ...shadows.card,
  },
  heroEyebrow: {
    fontSize: 11,
    ...fontStyles.bold,
    letterSpacing: 1.4,
    color: colors.accent,
  },
  heroTitle: {
    marginTop: 10,
    fontSize: 28,
    lineHeight: 34,
    ...fontStyles.bold,
    color: colors.text,
  },
  heroDesc: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  historyButton: {
    alignSelf: 'flex-start',
    minHeight: 40,
    marginTop: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  historyButtonText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  noticeTitle: {
    fontSize: 15,
    ...fontStyles.bold,
    color: colors.text,
  },
  noticeText: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  sourceMarketplaceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.soft,
  },
  sourceMarketplaceImageWrap: {
    width: 78,
    height: 78,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSoft,
  },
  sourceMarketplaceImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceSoft,
  },
  sourceMarketplaceImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceMarketplaceBody: {
    flex: 1,
    minWidth: 0,
  },
  sourceMarketplaceLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.accent,
  },
  sourceMarketplaceTitle: {
    marginTop: 4,
    fontSize: 15,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  sourceMarketplaceMeta: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  sourceMarketplaceMetaRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  sourceMarketplacePrice: {
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  sourceMarketplaceDivider: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedSoft,
  },
  sourceMarketplaceInlineMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  sourceMarketplaceTryOnButton: {
    alignSelf: 'flex-start',
    minHeight: 32,
    marginTop: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceMarketplaceTryOnText: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.text,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  sectionTitle: {
    fontSize: 18,
    ...fontStyles.bold,
    color: colors.text,
    marginBottom: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipActive: {
    backgroundColor: colors.text,
  },
  chipText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  chipTextActive: {
    color: '#fff',
  },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    marginBottom: 12,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  helperText: {
    marginBottom: 8,
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.muted,
  },
  weatherBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: colors.bg,
  },
  weatherHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  weatherTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  weatherTitle: {
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  weatherDescription: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  weatherStatusCard: {
    minHeight: 62,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weatherStatusIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  weatherStatusCopy: {
    flex: 1,
    minWidth: 0,
  },
  weatherStatusLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.muted,
  },
  weatherStatusValue: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  weatherErrorText: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
  weatherActionRow: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  weatherModeRow: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  weatherModeButton: {
    minHeight: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.surface,
  },
  weatherModeButtonActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  weatherModeButtonText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  weatherModeButtonTextActive: {
    color: '#fff',
  },
  weatherActionButton: {
    minHeight: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  weatherActionText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  weatherSearchRow: {
    marginTop: 10,
    flexDirection: 'row',
    gap: 8,
  },
  weatherSearchInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
  },
  weatherSearchButton: {
    minWidth: 64,
    minHeight: 40,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  weatherSearchButtonDisabled: {
    opacity: 0.62,
  },
  weatherSearchButtonText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: '#fff',
  },
  weatherResultList: {
    marginTop: 8,
    gap: 6,
  },
  weatherResultButton: {
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
  },
  weatherResultButtonActive: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  weatherResultCopy: {
    flex: 1,
    minWidth: 0,
  },
  weatherResultText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  weatherResultMeta: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  weatherSearchHint: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  excludedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: spacing.md,
  },
  excludedHeaderRow: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  excludedHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  excludedSummaryText: {
    fontSize: 11,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.muted,
  },
  filterButton: {
    minHeight: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
  },
  filterButtonActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  filterButtonText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterButtonTextActive: {
    color: '#fff',
  },
  activeFilterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  activeFilterChip: {
    minHeight: 32,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
  },
  activeFilterText: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.text,
  },
  searchBox: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  searchClearButton: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  clearFilterButton: {
    minHeight: 32,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  clearFilterText: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.text,
  },
  excludedCard: {
    position: 'relative',
    width: '48%',
    minHeight: 196,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 10,
  },
  excludedCardActive: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  excludedImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  excludedImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  excludedCardBody: {
    marginTop: 10,
    minWidth: 0,
  },
  excludedTitle: {
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  excludedTitleActive: {
    color: colors.text,
  },
  excludedCheckIcon: {
    position: 'absolute',
    top: 14,
    right: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
  },
  errorText: {
    marginBottom: 12,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  primaryButtonText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: '#fff',
  },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: spacing.md,
  },
  resultHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  resultEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.2,
    ...fontStyles.bold,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  resultStatus: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.accent,
  },
  resultSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  resultSummaryChip: {
    width: '48%',
    minHeight: 58,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  resultSummaryLabel: {
    fontSize: 10,
    lineHeight: 14,
    ...fontStyles.bold,
    color: colors.muted,
  },
  resultSummaryValue: {
    marginTop: 3,
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  rationaleBox: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    borderRadius: radius.lg,
    backgroundColor: '#ecfdf5',
    padding: spacing.md,
  },
  rationale: {
    flex: 1,
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },
  recommendedList: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  recommendedCard: {
    width: '48%',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.sm,
    backgroundColor: colors.surface,
  },
  sourceRecommendedCard: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  recommendedImageWrap: {
    width: '100%',
    aspectRatio: 0.82,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendedImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceSoft,
  },
  recommendedImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendedBody: {
    paddingTop: spacing.sm,
  },
  recommendedTitle: {
    minHeight: 36,
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  sourceRecommendedLabel: {
    marginBottom: 4,
    fontSize: 10,
    lineHeight: 14,
    ...fontStyles.bold,
    color: colors.accent,
  },
  recommendedMeta: {
    marginTop: 5,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  recommendedTagPill: {
    marginTop: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  recommendedTags: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.accent,
    ...fontStyles.bold,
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
  },
  feedbackRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  feedbackButton: {
    minHeight: 40,
    minWidth: 88,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackButtonActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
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
    marginTop: 12,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  secondaryButton: {
    marginTop: spacing.lg,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.primarySoft,
  },
  retryButton: {
    marginTop: spacing.sm,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    ...shadows.primary,
  },
  retryButtonText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: '#fff',
  },
  secondaryButtonDisabled: {
    opacity: 0.5,
  },
  secondaryButtonText: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  virtualTryOnPrefetchText: {
    marginTop: 8,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  filterModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  filterModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.36)',
  },
  filterSheet: {
    maxHeight: '84%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
  },
  filterHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginBottom: spacing.md,
  },
  filterSheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: spacing.md,
  },
  filterSheetTitle: {
    fontSize: 18,
    lineHeight: 24,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterSheetSubtitle: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  filterResetButton: {
    minHeight: 34,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  filterResetText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterGroupList: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  filterGroup: {
    gap: 8,
  },
  filterGroupTitle: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    minHeight: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg,
  },
  filterChipActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  filterSwatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterSwatchActive: {
    borderColor: '#fff',
  },
  filterChipText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterChipTextActive: {
    color: '#fff',
  },
  filterChipCount: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.muted,
  },
  filterChipCountActive: {
    color: 'rgba(255, 255, 255, 0.78)',
  },
  filterDoneButton: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterDoneText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: '#fff',
  },
});
