import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../../src/components/screen';
import {
  ActionButton,
  EmptyState,
  ErrorBanner,
  ImageFallback,
  SectionHeader,
  SkeletonBlock,
  SurfaceCard,
  getPressedStyle,
} from '../../src/components/ui';
import { getClothingItems, getMarketplaceItems, getOutfits, resolveBackendMediaUrl } from '../../src/services/api';
import {
  getClothingCategoryLabel,
  getClothingItemDisplayTitle,
} from '../../src/services/clothing-labels';
import { getClothingColorLabel } from '../../src/services/clothing-colors';
import { formatCurrencyAmount, getMarketplaceConditionLabel } from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl, resolveRenderableMediaUrl } from '../../src/services/media-url';
import type { ClothingItem, MarketplaceItem, Outfit } from '../../src/services/types';
import {
  fetchWeatherForCoordinates,
  getCurrentCoordinates,
  getWeatherConditionLabel,
  type WeatherSnapshot,
} from '../../src/services/weather';
import { useFeedbackToast } from '../../src/state/feedback-toast-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, spacing } from '../../src/theme/tokens';

const HOME_EXIT_BACK_PRESS_WINDOW_MS = 2000;

const quickLinks = [
  {
    id: 'closet-upload',
    title: '옷 추가',
    icon: 'camera-outline' as const,
    route: '/closet-upload',
  },
  {
    id: 'marketplace',
    title: '마켓',
    icon: 'bag-handle-outline' as const,
    route: '/marketplace',
  },
  {
    id: 'outfit-create',
    title: '코디 만들기',
    icon: 'albums-outline' as const,
    route: '/outfit-create',
  },
  {
    id: 'community',
    title: '커뮤니티',
    icon: 'people-outline' as const,
    route: '/community',
  },
];

const styleTipPool = [
  {
    title: '레이어드 룩',
    caption: '가벼운 상의에 아우터를 더해봐요.',
    icon: 'layers-outline' as const,
  },
  {
    title: '미니멀 포인트',
    caption: '한두 가지 옷만 또렷하게 보여 주세요.',
    icon: 'color-palette-outline' as const,
  },
  {
    title: '톤온톤 조합',
    caption: '비슷한 색감을 맞추면 차분하고 정돈된 분위기가 나요.',
    icon: 'color-filter-outline' as const,
  },
  {
    title: '실루엣 균형',
    caption: '넉넉한 상의에는 깔끔한 하의를 매치해요.',
    icon: 'body-outline' as const,
  },
  {
    title: '포인트 컬러',
    caption: '기본색 코디에 선명한 컬러를 하나 더해요.',
    icon: 'sparkles-outline' as const,
  },
];

function getRandomStyleTips() {
  return [...styleTipPool].sort(() => Math.random() - 0.5).slice(0, 2);
}

function getOutfitFallbackTitle(outfit: Outfit) {
  return outfit.name?.trim() || '이름 없는 코디';
}

async function getReferencedClothingItems(accessToken: string, clothingItemIds: string[]) {
  const targetIds = new Set(clothingItemIds);

  if (targetIds.size === 0) {
    return [];
  }

  const firstPage = await getClothingItems(accessToken, { page: 1, page_size: 100 });
  const remainingPages =
    firstPage.pagination.total_pages > 1
      ? await Promise.all(
          Array.from({ length: firstPage.pagination.total_pages - 1 }, (_, index) =>
            getClothingItems(accessToken, { page: index + 2, page_size: 100 })
          )
        )
      : [];

  return [firstPage, ...remainingPages]
    .flatMap((response) => response.items)
    .filter((item) => targetIds.has(item.id));
}

function getHomeClothingMeta(item: ClothingItem) {
  return [getClothingColorLabel(item.color), getClothingCategoryLabel(item.category)]
    .filter(Boolean)
    .join(' · ');
}

function getMarketplaceCardSubtitle(item: MarketplaceItem) {
  return getMarketplaceConditionLabel(item.condition);
}

function formatTemperature(value: number) {
  return `${Math.round(value)}°C`;
}

function getWeatherStyleComment(snapshot: WeatherSnapshot | null, recommendationReady: boolean) {
  if (!snapshot) {
    return recommendationReady
      ? '오늘 입기 좋은 조합을 바로 찾아요.'
      : '옷을 조금 더 추가하면 날씨 추천이 더 좋아져요.';
  }

  const condition = snapshot.weatherCondition;
  const temperature = snapshot.temperatureCelsius;

  if (condition === 'rain' || condition === 'storm') {
    return '젖어도 부담 적은 겉옷과 어두운 톤 조합이 좋아요.';
  }

  if (condition === 'snow') {
    return '보온감 있는 아우터와 미끄럽지 않은 신발이 좋아요.';
  }

  if (condition === 'fog') {
    return '차분한 톤에 밝은 포인트를 하나 더하면 좋아요.';
  }

  if (temperature >= 28) {
    return '가볍고 통기성 좋은 옷으로 시원하게 입기 좋은 날이에요.';
  }

  if (temperature >= 23) {
    return '얇은 상의와 산뜻한 컬러 조합이 잘 어울려요.';
  }

  if (temperature >= 16) {
    return '가벼운 아우터를 더하면 편안하게 입을 수 있어요.';
  }

  if (temperature >= 8) {
    return '니트나 재킷처럼 보온감 있는 옷이 좋아요.';
  }

  return '두께감 있는 아우터와 따뜻한 이너 조합이 필요해요.';
}

function getHeroWeatherTitle(snapshot: WeatherSnapshot | null, loading: boolean) {
  if (loading && !snapshot) {
    return '날씨를 확인하고 있어요';
  }

  if (!snapshot) {
    return '오늘의 스타일을 준비해요';
  }

  return `${snapshot.locationLabel} ${formatTemperature(snapshot.temperatureCelsius)} · ${getWeatherConditionLabel(
    snapshot.weatherCondition
  )}`;
}

function formatRefreshTime(value: Date | null) {
  if (!value) {
    return '아직 갱신하지 않았어요';
  }

  return `마지막 갱신 ${value.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function HomeSectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action: ReactNode;
}) {
  return (
    <View style={styles.homeSectionHeader}>
      <View style={styles.homeSectionTitleRow}>
        <Text style={styles.homeSectionTitle}>{title}</Text>
        {action}
      </View>
      <Text style={styles.homeSectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const layout = useResponsiveLayout();
  const exitBackPressedAtRef = useRef(0);
  const { accessToken, isAuthenticated, user } = useSession();
  const { showToast } = useFeedbackToast();
  const [closetCount, setClosetCount] = useState(0);
  const [outfitCount, setOutfitCount] = useState(0);
  const [recentClothingItems, setRecentClothingItems] = useState<ClothingItem[]>([]);
  const [recentOutfits, setRecentOutfits] = useState<Outfit[]>([]);
  const [featuredMarketplaceItems, setFeaturedMarketplaceItems] = useState<MarketplaceItem[]>([]);
  const [imageUriByClothingItemId, setImageUriByClothingItemId] = useState<Record<string, string>>({});
  const [imageUriByMarketplaceItemId, setImageUriByMarketplaceItemId] = useState<Record<string, string>>({});
  const [previewImageUriByAssetId, setPreviewImageUriByAssetId] = useState<Record<string, string>>({});
  const [brokenClothingImageIds, setBrokenClothingImageIds] = useState<Record<string, boolean>>({});
  const [brokenMarketplaceImageIds, setBrokenMarketplaceImageIds] = useState<Record<string, boolean>>({});
  const [brokenOutfitImageIds, setBrokenOutfitImageIds] = useState<Record<string, boolean>>({});
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryLoadedOnce, setSummaryLoadedOnce] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [lastWeatherRefreshAt, setLastWeatherRefreshAt] = useState<Date | null>(null);
  const [randomStyleTips] = useState(getRandomStyleTips);

  const previewCardWidth = Math.min(178, Math.floor(layout.width * 0.42));
  const closetCardWidth = Math.min(126, Math.floor(layout.width * 0.3));
  const marketplaceCardWidth = Math.min(156, Math.floor(layout.width * 0.38));

  const loadSummary = useCallback(async () => {
    if (!accessToken) {
      setClosetCount(0);
      setOutfitCount(0);
      setRecentClothingItems([]);
      setRecentOutfits([]);
      setFeaturedMarketplaceItems([]);
      setImageUriByClothingItemId({});
      setImageUriByMarketplaceItemId({});
      setPreviewImageUriByAssetId({});
      setBrokenClothingImageIds({});
      setBrokenMarketplaceImageIds({});
      setBrokenOutfitImageIds({});
      setSummaryLoadedOnce(false);
      setSummaryError(null);
      return;
    }

    setSummaryLoading(true);
    setSummaryError(null);

    try {
      const [closetResponse, outfitsResponse, marketplaceResponse] = await Promise.all([
        getClothingItems(accessToken, { page: 1, page_size: 6 }),
        getOutfits(accessToken, { page: 1, page_size: 6 }),
        getMarketplaceItems(accessToken, { page: 1, page_size: 20, status: 'active' }),
      ]);
      const recentItems = closetResponse.items.slice(0, 6);
      const recentLooks = outfitsResponse.items.slice(0, 6);
      const featuredItems = marketplaceResponse.items
        .filter((item) => item.seller_user_id !== user?.id)
        .slice(0, 6);
      const recentItemIdSet = new Set(recentItems.map((item) => item.id));
      const missingLookClothingItemIds = Array.from(
        new Set(recentLooks.flatMap((outfit) => outfit.clothing_item_ids))
      ).filter((clothingItemId) => !recentItemIdSet.has(clothingItemId));
      const referencedLookItems = await getReferencedClothingItems(accessToken, missingLookClothingItemIds);
      const imageSourceItems = Array.from(
        new Map([...recentItems, ...referencedLookItems].map((item) => [item.id, item])).values()
      );
      const previewAssetIds = Array.from(
        new Set(
          recentLooks
            .map((outfit) => outfit.preview_media_asset_id)
            .filter((mediaAssetId): mediaAssetId is string => Boolean(mediaAssetId))
        )
      );
      const [clothingImageEntries, marketplaceImageEntries, previewImageEntries] = await Promise.all([
        Promise.all(
          imageSourceItems.map(async (item) => {
            try {
              const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
              return imageUri ? ([item.id, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        ),
        Promise.all(
          featuredItems.map(async (item) => {
            try {
              const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
              return imageUri ? ([item.id, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        ),
        Promise.all(
          previewAssetIds.map(async (mediaAssetId) => {
            try {
              const imageUri = await resolveMediaAssetRenderableUrl(accessToken, mediaAssetId);
              return imageUri ? ([mediaAssetId, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        ),
      ]);

      setClosetCount(closetResponse.pagination.total_items);
      setOutfitCount(outfitsResponse.pagination.total_items);
      setRecentClothingItems(recentItems);
      setRecentOutfits(recentLooks);
      setFeaturedMarketplaceItems(featuredItems);
      setBrokenClothingImageIds({});
      setBrokenMarketplaceImageIds({});
      setBrokenOutfitImageIds({});
      setImageUriByClothingItemId(
        Object.fromEntries(clothingImageEntries.filter((entry): entry is readonly [string, string] => entry !== null))
      );
      setImageUriByMarketplaceItemId(
        Object.fromEntries(marketplaceImageEntries.filter((entry): entry is readonly [string, string] => entry !== null))
      );
      setPreviewImageUriByAssetId(
        Object.fromEntries(previewImageEntries.filter((entry): entry is readonly [string, string] => entry !== null))
      );
      setSummaryLoadedOnce(true);
    } catch (nextError) {
      setSummaryLoadedOnce(true);
      setSummaryError(getApiErrorMessage(nextError, '홈 화면을 새로고침하지 못했어요.'));
    } finally {
      setSummaryLoading(false);
    }
  }, [accessToken, user?.id]);

  const loadHeroWeather = useCallback(async () => {
    if (!accessToken) {
      setWeatherSnapshot(null);
      setWeatherLoading(false);
      return;
    }

    setWeatherLoading(true);

    try {
      const coordinates = await getCurrentCoordinates();
      const snapshot = await fetchWeatherForCoordinates(
        accessToken,
        coordinates.latitude,
        coordinates.longitude,
        coordinates.locationLabel
      );
      setWeatherSnapshot(snapshot);
    } catch {
      setWeatherSnapshot(null);
    } finally {
      setLastWeatherRefreshAt(new Date());
      setWeatherLoading(false);
    }
  }, [accessToken]);

  const handleRefresh = useCallback(() => {
    void loadSummary();
    void loadHeroWeather();
  }, [loadHeroWeather, loadSummary]);

  useFocusEffect(
    useCallback(() => {
      void loadSummary();
      void loadHeroWeather();
    }, [loadHeroWeather, loadSummary])
  );

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        const now = Date.now();

        if (now - exitBackPressedAtRef.current <= HOME_EXIT_BACK_PRESS_WINDOW_MS) {
          BackHandler.exitApp();
          return true;
        }

        exitBackPressedAtRef.current = now;
        showToast({
          body: '한 번 더 누르면 앱이 종료돼요.',
          tone: 'info',
        });
        return true;
      });

      return () => {
        exitBackPressedAtRef.current = 0;
        backHandler.remove();
      };
    }, [showToast])
  );

  const recommendationReady = isAuthenticated && closetCount >= 2;
  const heroWeatherTitle = getHeroWeatherTitle(weatherSnapshot, weatherLoading);
  const heroWeatherComment = getWeatherStyleComment(weatherSnapshot, recommendationReady);
  const showInitialSummaryLoading = isAuthenticated && (summaryLoading || !summaryLoadedOnce);

  const summaryCards = useMemo(
    () => [
      {
        label: '옷장',
        value: showInitialSummaryLoading ? '-' : `${closetCount}개`,
        caption: isAuthenticated ? '보유한 옷' : '로그인 필요',
        route: '/closet',
      },
      {
        label: '코디',
        value: showInitialSummaryLoading ? '-' : `${outfitCount}개`,
        caption: isAuthenticated ? '저장한 룩' : '로그인 필요',
        route: '/outfits',
      },
      {
        label: '추천',
        value: showInitialSummaryLoading ? '-' : recommendationReady ? '추천 가능' : '옷 필요',
        caption: isAuthenticated ? '옷 2개부터 추천' : '로그인 필요',
        route: recommendationReady ? '/recommend' : '/closet-upload',
      },
    ],
    [closetCount, isAuthenticated, outfitCount, recommendationReady, showInitialSummaryLoading]
  );

  return (
    <ScreenScrollView
      refreshControl={(
        <RefreshControl
          refreshing={summaryLoading || weatherLoading}
          onRefresh={handleRefresh}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
      <SurfaceCard tone="inverted" style={styles.heroCard}>
        <View style={styles.heroCopy}>
          <View style={styles.heroWeatherTopRow}>
            <View style={styles.heroWeatherMetaRow}>
              <View style={styles.heroWeatherIcon}>
                {weatherLoading ? (
                  <Ionicons name="sync-outline" size={16} color="#fff" />
                ) : (
                  <Ionicons name="partly-sunny-outline" size={16} color="#fff" />
                )}
              </View>
              <Text style={styles.heroEyebrow}>오늘의 날씨</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="날씨 새로고침"
              style={({ pressed }) => [styles.heroRefreshButton, getPressedStyle(pressed, weatherLoading)]}
              onPress={() => void loadHeroWeather()}
              disabled={weatherLoading}
            >
              <Ionicons name="refresh" size={17} color="#fff" />
            </Pressable>
          </View>
          <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
            {heroWeatherTitle}
          </Text>
          <Text style={styles.heroText}>{heroWeatherComment}</Text>
          <Text style={styles.heroUpdatedText}>{formatRefreshTime(lastWeatherRefreshAt)}</Text>
        </View>

        <View style={styles.heroActions}>
          <ActionButton
            title="추천받기"
            variant="ghostOnDark"
            icon="sparkles"
            style={styles.heroActionButton}
            onPress={() => router.push(recommendationReady ? '/recommend' : '/closet-upload')}
          />
          <ActionButton
            title="피팅하기"
            variant="ghostOnDark"
            icon="scan"
            style={styles.heroActionButton}
            onPress={() => router.push('/virtual-fitting')}
          />
        </View>

        <View style={styles.heroQuickPanel}>
          {quickLinks.map((item) => (
            <Pressable
              key={item.id}
              style={({ pressed }) => [styles.heroQuickButton, getPressedStyle(pressed)]}
              onPress={() => router.push(item.route as never)}
            >
              <View style={styles.heroQuickIcon}>
                <Ionicons name={item.icon} size={17} color="#fff" />
              </View>
              <Text style={styles.heroQuickText} numberOfLines={1}>{item.title}</Text>
            </Pressable>
          ))}
        </View>
      </SurfaceCard>

      <View style={styles.statsRow}>
        {summaryCards.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={`${item.label} 화면으로 이동`}
            style={({ pressed }) => [styles.statPressable, getPressedStyle(pressed)]}
            onPress={() => router.push(item.route as never)}
          >
            <SurfaceCard tone="soft" style={styles.statCard} padding={spacing.md}>
              <View style={styles.statHeaderRow}>
                <Text style={styles.statLabel}>{item.label}</Text>
                <Ionicons name="chevron-forward" size={13} color={colors.muted} />
              </View>
              <Text style={styles.statValue}>{item.value}</Text>
              <Text style={styles.statCaption}>{item.caption}</Text>
            </SurfaceCard>
          </Pressable>
        ))}
      </View>

      {summaryError ? <ErrorBanner message={summaryError} /> : null}

      <HomeSectionHeader
        title="마켓"
        subtitle="내 옷장 속 옷들과 잘 어울리는 상품들이에요."
        action={(
          <Pressable
            accessibilityLabel="마켓 탭으로 이동"
            accessibilityRole="button"
            style={({ pressed }) => [styles.sectionArrowButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/marketplace' as never)}
          >
            <Ionicons name="chevron-forward" size={17} color={colors.text} />
          </Pressable>
        )}
      />
      {showInitialSummaryLoading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={[styles.marketSkeletonCard, { width: marketplaceCardWidth }]}>
              <SkeletonBlock height={marketplaceCardWidth * 1.28} radius={radius.md} />
              <SkeletonBlock width="82%" height={11} radius={6} style={styles.skeletonLine} />
              <SkeletonBlock width="52%" height={12} radius={6} style={styles.skeletonLineCompact} />
            </View>
          ))}
        </ScrollView>
      ) : featuredMarketplaceItems.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {featuredMarketplaceItems.map((item) => {
            const imageUri = imageUriByMarketplaceItemId[item.id] ?? (item.image_url ? resolveBackendMediaUrl(item.image_url) : null);
            const imageSourceUri = imageUri && !brokenMarketplaceImageIds[item.id] ? imageUri : null;

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.marketCard, { width: marketplaceCardWidth }, getPressedStyle(pressed)]}
                onPress={() => router.push(`/marketplace/${item.id}`)}
              >
                <View style={styles.marketImageWrap}>
                  {imageSourceUri ? (
                    <Image
                      source={{ uri: imageSourceUri }}
                      style={styles.marketImage}
                      resizeMode="cover"
                      onError={() => setBrokenMarketplaceImageIds((current) => ({ ...current, [item.id]: true }))}
                    />
                  ) : (
                    <ImageFallback label="" icon="bag-handle-outline" tone="market" style={styles.marketImage} />
                  )}
                  <View style={styles.marketConditionBadge}>
                    <Text style={styles.marketConditionText}>{getMarketplaceCardSubtitle(item)}</Text>
                  </View>
                </View>
                <Text style={styles.marketTitle} numberOfLines={2}>{item.title}</Text>
                <View style={styles.marketMetaRow}>
                  <Text style={styles.marketPrice}>{formatCurrencyAmount(item.price, item.currency)}</Text>
                  <Ionicons name="sparkles-outline" size={13} color={colors.muted} />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.sectionEmptyWrap}>
          <EmptyState
            title="판매 중인 상품이 없어요"
            subtitle="마켓에 올릴 옷이 있다면 바로 등록할 수 있어요."
            icon="bag-handle-outline"
            actionLabel="상품 등록"
            onAction={() => router.push('/marketplace-create')}
          />
        </View>
      )}

      <HomeSectionHeader
        title="내 옷장"
        subtitle="최근 추가한 옷을 바로 열어요."
        action={(
          <Pressable
            accessibilityLabel="옷장 탭으로 이동"
            accessibilityRole="button"
            style={({ pressed }) => [styles.sectionArrowButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/closet' as never)}
          >
            <Ionicons name="chevron-forward" size={17} color={colors.text} />
          </Pressable>
        )}
      />
      {showInitialSummaryLoading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={[styles.closetSkeletonCard, { width: closetCardWidth }]}>
              <SkeletonBlock height={closetCardWidth * 1.18} radius={radius.md} />
              <SkeletonBlock width="82%" height={11} radius={6} style={styles.skeletonLine} />
            </View>
          ))}
        </ScrollView>
      ) : recentClothingItems.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {recentClothingItems.map((item) => {
            const imageUri = imageUriByClothingItemId[item.id] ?? resolveBackendMediaUrl(item.image_url);
            const imageSourceUri = imageUri && !brokenClothingImageIds[item.id] ? imageUri : null;

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.closetCard, { width: closetCardWidth }, getPressedStyle(pressed)]}
                onPress={() => router.push(`/closet/${item.id}`)}
              >
                {imageSourceUri ? (
                  <Image
                    source={{ uri: imageSourceUri }}
                    style={styles.closetImage}
                    resizeMode="cover"
                    onError={() => setBrokenClothingImageIds((current) => ({ ...current, [item.id]: true }))}
                  />
                ) : (
                  <ImageFallback label="" icon="shirt-outline" tone="closet" style={styles.closetImage} />
                )}
                <View style={styles.closetCardBody}>
                  <Text style={styles.closetTitle} numberOfLines={1}>{getClothingItemDisplayTitle(item)}</Text>
                  <Text style={styles.closetMeta} numberOfLines={1}>{getHomeClothingMeta(item)}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.sectionEmptyWrap}>
          <EmptyState
            title="옷장이 비어 있어요"
            subtitle="첫 옷을 추가하면 추천과 피팅에 바로 사용할 수 있어요."
            icon="shirt-outline"
            actionLabel="옷 추가"
            onAction={() => router.push('/closet-upload')}
          />
        </View>
      )}

      <HomeSectionHeader
        title="내 코디"
        subtitle="최근 저장한 조합을 이어서 볼 수 있어요."
        action={(
          <Pressable
            accessibilityLabel="코디 탭으로 이동"
            accessibilityRole="button"
            style={({ pressed }) => [styles.sectionArrowButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/outfits' as never)}
          >
            <Ionicons name="chevron-forward" size={17} color={colors.text} />
          </Pressable>
        )}
      />
      {showInitialSummaryLoading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={[styles.lookSkeletonCard, { width: previewCardWidth }]}>
              <SkeletonBlock height={previewCardWidth * 1.45} radius={radius.lg} />
              <SkeletonBlock width="76%" height={12} radius={6} style={styles.skeletonLine} />
            </View>
          ))}
        </ScrollView>
      ) : recentOutfits.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {recentOutfits.map((outfit) => {
            const previewImageUri = outfit.preview_media_asset_id
              ? previewImageUriByAssetId[outfit.preview_media_asset_id]
              : null;
            const representativeImageUri = outfit.clothing_item_ids
              .map((clothingItemId) => imageUriByClothingItemId[clothingItemId])
              .find((nextImageUri): nextImageUri is string => Boolean(nextImageUri));
            const imageUri = previewImageUri ?? representativeImageUri ?? null;
            const imageSourceUri = imageUri && !brokenOutfitImageIds[outfit.id] ? imageUri : null;

            return (
              <Pressable
                key={outfit.id}
                style={({ pressed }) => [styles.lookCard, { width: previewCardWidth }, getPressedStyle(pressed)]}
                onPress={() => router.push(`/outfits/${outfit.id}`)}
              >
                {imageSourceUri ? (
                  <Image
                    source={{ uri: imageSourceUri }}
                    style={styles.lookImage}
                    resizeMode="contain"
                    onError={() => setBrokenOutfitImageIds((current) => ({ ...current, [outfit.id]: true }))}
                  />
                ) : (
                  <ImageFallback label="" icon="albums-outline" tone="outfit" style={styles.lookImage} />
                )}
                <Text style={styles.lookTitle} numberOfLines={1}>{getOutfitFallbackTitle(outfit)}</Text>
                <Text style={styles.lookMeta}>옷 {outfit.clothing_item_ids.length}개</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.sectionEmptyWrap}>
          <EmptyState
            title="저장한 코디가 없어요"
            subtitle="코디를 만들거나 추천받아 첫 조합을 저장해요."
            icon="albums-outline"
            actionLabel="코디 만들기"
            onAction={() => router.push('/outfit-create')}
          />
        </View>
      )}

      <SectionHeader title="스타일 가이드" subtitle="오늘 코디에 참고해요." />
      <View style={styles.tipList}>
        {randomStyleTips.map((tip) => (
          <SurfaceCard key={tip.title} tone="soft" style={styles.tipCard}>
            <View style={styles.tipIconWrap}>
              <Ionicons name={tip.icon} size={18} color={colors.text} />
            </View>
            <View style={styles.tipCopy}>
              <Text style={styles.tipTitle}>{tip.title}</Text>
              <Text style={styles.tipCaption}>{tip.caption}</Text>
            </View>
          </SurfaceCard>
        ))}
      </View>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    paddingVertical: 22,
    marginBottom: spacing.lg,
  },
  heroCopy: {
    gap: spacing.sm,
  },
  heroWeatherTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroWeatherMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroWeatherIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEyebrow: {
    ...fontStyles.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: 'rgba(255,255,255,0.78)',
  },
  heroRefreshButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...fontStyles.bold, fontSize: 26, lineHeight: 32, color: '#fff' },
  heroText: {
    ...fontStyles.regular,
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.8)',
  },
  heroUpdatedText: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: 'rgba(255,255,255,0.58)',
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.md,
  },
  heroActionButton: {
    flex: 1,
    minWidth: 0,
  },
  heroQuickPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  heroQuickButton: {
    width: '48%',
    minHeight: 42,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  heroQuickIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroQuickText: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
    color: '#fff',
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  statPressable: {
    flex: 1,
    minWidth: 0,
  },
  statCard: {
    flex: 1,
    minWidth: 0,
  },
  statHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  statLabel: {
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.muted,
  },
  statValue: {
    ...fontStyles.bold,
    marginTop: 6,
    fontSize: 18,
    color: colors.text,
  },
  statCaption: {
    ...fontStyles.regular,
    marginTop: 5,
    fontSize: 10,
    lineHeight: 14,
    color: colors.muted,
  },
  homeSectionHeader: {
    marginBottom: spacing.lg,
  },
  homeSectionTitleRow: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  homeSectionTitle: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    fontSize: 18,
    color: colors.text,
  },
  homeSectionSubtitle: {
    ...fontStyles.regular,
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  sectionArrowButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  horizontalList: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
    paddingBottom: spacing.lg,
  },
  sectionEmptyWrap: {
    marginBottom: spacing.lg,
  },
  marketCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 7,
  },
  marketImageWrap: {
    aspectRatio: 0.78,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  marketImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceMuted,
  },
  marketConditionBadge: {
    position: 'absolute',
    top: 7,
    right: 7,
    minHeight: 23,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  marketConditionText: {
    ...fontStyles.bold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.text,
  },
  marketTitle: {
    ...fontStyles.regular,
    minHeight: 36,
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  marketMetaRow: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  marketPrice: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  marketSkeletonCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.sm,
  },
  lookCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 7,
  },
  lookImage: {
    width: '100%',
    aspectRatio: 0.68,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  lookTitle: {
    ...fontStyles.bold,
    marginTop: spacing.sm,
    fontSize: 13,
    color: colors.text,
  },
  lookMeta: {
    ...fontStyles.regular,
    marginTop: 3,
    fontSize: 11,
    color: colors.muted,
  },
  lookSkeletonCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.sm,
  },
  closetCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 7,
  },
  closetImage: {
    width: '100%',
    aspectRatio: 0.86,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  closetTitle: {
    ...fontStyles.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  closetMeta: {
    ...fontStyles.regular,
    marginTop: 3,
    fontSize: 10,
    lineHeight: 14,
    color: colors.muted,
  },
  closetCardBody: {
    paddingTop: spacing.sm,
    paddingBottom: 2,
  },
  closetSkeletonCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.sm,
  },
  skeletonLine: {
    marginTop: spacing.sm,
  },
  skeletonLineCompact: {
    marginTop: -2,
  },
  tipList: {
    gap: 10,
    marginBottom: spacing.lg,
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
  },
  tipIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipCopy: { flex: 1 },
  tipTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    color: colors.text,
  },
  tipCaption: {
    ...fontStyles.regular,
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
