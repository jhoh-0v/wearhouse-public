import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmptyState, ErrorBanner, FloatingActionButton, GridSkeleton, ImageFallback, ScreenHeader, SurfaceCard, getPressedStyle } from '../../src/components/ui';
import { ScreenScrollView } from '../../src/components/screen';
import { getMarketplaceItems } from '../../src/services/api';
import { formatCurrencyAmount, getMarketplaceConditionLabel } from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../../src/services/media-url';
import type { MarketplaceCondition, MarketplaceItem } from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

type MarketplaceStatusFilter = 'all' | 'active' | 'sold';
type MarketplaceFilterMenu = 'status' | 'sort' | 'condition' | null;

const statusFilters: { id: MarketplaceStatusFilter; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'active', label: '판매 중' },
  { id: 'sold', label: '판매 완료' },
];

const conditionFilters: { id: 'all' | MarketplaceCondition; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'new', label: '새 상품' },
  { id: 'like_new', label: '거의 새 상품' },
  { id: 'good', label: '좋음' },
  { id: 'fair', label: '보통' },
  { id: 'worn', label: '사용감 있음' },
];

const sortOptions = [
  { id: 'latest', label: '최신순' },
  { id: 'price_low', label: '낮은 가격 순' },
  { id: 'price_high', label: '높은 가격 순' },
] as const;

function getSelectedLabel<T extends string>(options: readonly { id: T; label: string }[], value: T) {
  return options.find((option) => option.id === value)?.label ?? value;
}

export default function MarketplaceScreen() {
  const router = useRouter();
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated } = useSession();
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [imageUriByItemId, setImageUriByItemId] = useState<Record<string, string>>({});
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<MarketplaceStatusFilter>('active');
  const [selectedCondition, setSelectedCondition] = useState<'all' | MarketplaceCondition>('all');
  const [sortMode, setSortMode] = useState<(typeof sortOptions)[number]['id']>('latest');
  const [openFilterMenu, setOpenFilterMenu] = useState<MarketplaceFilterMenu>(null);
  const hasActiveStatusFilter = selectedStatus !== 'active';
  const hasActiveConditionFilter = selectedCondition !== 'all';
  const hasActiveSortFilter = sortMode !== 'latest';
  const activeFilterCount = [hasActiveStatusFilter, hasActiveConditionFilter, hasActiveSortFilter].filter(Boolean).length;

  const loadItems = useCallback(async () => {
    if (!accessToken) {
      setItems([]);
      setImageUriByItemId({});
      setBrokenImageIds({});
      setLoadedOnce(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const baseParams = {
        page: 1,
        page_size: 40,
        condition: selectedCondition === 'all' ? undefined : selectedCondition,
      };
      const responses =
        selectedStatus === 'all'
          ? await Promise.all([
              getMarketplaceItems(accessToken, { ...baseParams, status: 'active' }),
              getMarketplaceItems(accessToken, { ...baseParams, status: 'sold' }),
            ])
          : [await getMarketplaceItems(accessToken, { ...baseParams, status: selectedStatus })];
      const marketplaceItems = responses.flatMap((response) => response.items);
      const imageUriEntries = await Promise.all(
        marketplaceItems.map(async (item) => {
          try {
            const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
            return imageUri ? ([item.id, imageUri] as const) : null;
          } catch {
            return null;
          }
        })
      );

      setItems(marketplaceItems);
      setBrokenImageIds({});
      setImageUriByItemId(
        Object.fromEntries(
          imageUriEntries.filter((entry): entry is readonly [string, string] => entry !== null)
        )
      );
      setLoadedOnce(true);
    } catch (nextError) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(nextError, '마켓 목록을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedCondition, selectedStatus]);

  useFocusEffect(
    useCallback(() => {
      void loadItems();
    }, [loadItems])
  );

  const visibleItems = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const filtered = items.filter((item) => {
      const haystack = `${item.title} ${item.description ?? ''} ${item.condition}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });

    return [...filtered].sort((left, right) => {
      if (sortMode === 'price_low') {
        return left.price - right.price;
      }

      if (sortMode === 'price_high') {
        return right.price - left.price;
      }

      return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
    });
  }, [items, searchQuery, sortMode]);

  const gridGap = 8;
  const gridItemWidth = Math.floor((layout.width - layout.screenPadding * 2 - gridGap * 2) / 3);
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && items.length === 0;

  return (
    <View style={styles.root}>
    <ScreenScrollView
      contentContainerStyle={styles.cardScrollContent}
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadItems()}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
      <ScreenHeader
        title="마켓"
        subtitle="내 옷장과 맞춰볼 상품을 찾고 안전하게 대화해요."
        eyebrow="MARKET"
        action={(
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="채팅 목록 보기"
            style={({ pressed }) => [styles.headerIconButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/chat')}
          >
            <Ionicons name="chatbubble-outline" size={19} color={colors.text} />
          </Pressable>
        )}
      />

      <View style={styles.marketHero}>
        <View style={styles.marketHeroCopy}>
          <Text style={styles.marketHeroEyebrow}>WEARHOUSE MARKET</Text>
          <Text style={styles.marketHeroTitle}>상품을 보고, 내 옷장과 바로 맞춰봐요.</Text>
          <Text style={styles.marketHeroText}>
            판매 중 상품은 코디 추천, 가상 피팅, 결제로 이어져요.
          </Text>
        </View>
        <View style={styles.marketHeroActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="판매 중 상품 보기"
            style={({ pressed }) => [styles.marketHeroChip, selectedStatus === 'active' && styles.marketHeroChipActive, getPressedStyle(pressed)]}
            onPress={() => setSelectedStatus('active')}
          >
            <Ionicons name="flash-outline" size={15} color={selectedStatus === 'active' ? '#fff' : colors.text} />
            <Text style={[styles.marketHeroChipText, selectedStatus === 'active' && styles.marketHeroChipTextActive]}>판매 중</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="상품 등록하기"
            style={({ pressed }) => [styles.marketHeroChip, getPressedStyle(pressed)]}
            onPress={() => router.push('/marketplace-create')}
          >
            <Ionicons name="add" size={15} color={colors.text} />
            <Text style={styles.marketHeroChipText}>등록</Text>
          </Pressable>
        </View>
      </View>

      {!isAuthenticated ? (
        <SurfaceCard tone="soft" style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>로그인해 주세요</Text>
          <Text style={styles.noticeText}>로그인 후 마켓을 이용해요.</Text>
        </SurfaceCard>
      ) : null}

      <View style={styles.marketTools}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="상품 검색"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {searchQuery.trim().length > 0 ? (
            <Pressable
              accessibilityLabel="마켓 검색어 지우기"
              style={styles.searchClearButton}
              onPress={() => setSearchQuery('')}
            >
              <Ionicons name="close" size={14} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterControlRow}>
          <Pressable
            style={({ pressed }) => [
              styles.filterControl,
              hasActiveStatusFilter && styles.filterControlActive,
              openFilterMenu === 'status' && styles.filterControlOpen,
              getPressedStyle(pressed),
            ]}
            onPress={() => setOpenFilterMenu((current) => (current === 'status' ? null : 'status'))}
          >
            <Text style={[styles.filterControlText, hasActiveStatusFilter && styles.filterControlTextActive]} numberOfLines={1}>
              {getSelectedLabel(statusFilters, selectedStatus)}
            </Text>
            <Ionicons
              name={openFilterMenu === 'status' ? 'chevron-up' : 'chevron-down'}
              size={13}
              color={hasActiveStatusFilter ? '#fff' : colors.text}
            />
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.filterControl,
              hasActiveSortFilter && styles.filterControlActive,
              openFilterMenu === 'sort' && styles.filterControlOpen,
              getPressedStyle(pressed),
            ]}
            onPress={() => setOpenFilterMenu((current) => (current === 'sort' ? null : 'sort'))}
          >
            <Text style={[styles.filterControlText, hasActiveSortFilter && styles.filterControlTextActive]} numberOfLines={1}>
              {getSelectedLabel(sortOptions, sortMode)}
            </Text>
            <Ionicons
              name={openFilterMenu === 'sort' ? 'chevron-up' : 'chevron-down'}
              size={13}
              color={hasActiveSortFilter ? '#fff' : colors.text}
            />
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.filterControl,
              hasActiveConditionFilter && styles.filterControlActive,
              openFilterMenu === 'condition' && styles.filterControlOpen,
              getPressedStyle(pressed),
            ]}
            onPress={() => setOpenFilterMenu((current) => (current === 'condition' ? null : 'condition'))}
          >
            <Text style={[styles.filterControlText, hasActiveConditionFilter && styles.filterControlTextActive]} numberOfLines={1}>
              {getSelectedLabel(conditionFilters, selectedCondition)}
            </Text>
            <Ionicons
              name={openFilterMenu === 'condition' ? 'chevron-up' : 'chevron-down'}
              size={13}
              color={hasActiveConditionFilter ? '#fff' : colors.text}
            />
          </Pressable>
        </View>

        {openFilterMenu ? (
          <View style={styles.dropdownMenu}>
            {openFilterMenu === 'status'
              ? statusFilters.map((filter) => (
                  <Pressable
                    key={filter.id}
                    style={({ pressed }) => [
                      styles.dropdownOption,
                      filter.id === selectedStatus && styles.dropdownOptionActive,
                      getPressedStyle(pressed),
                    ]}
                    onPress={() => {
                      setSelectedStatus(filter.id);
                      setOpenFilterMenu(null);
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, filter.id === selectedStatus && styles.dropdownOptionTextActive]}>
                      {filter.label}
                    </Text>
                    {filter.id === selectedStatus ? <Ionicons name="checkmark" size={16} color={colors.text} /> : null}
                  </Pressable>
                ))
              : null}
            {openFilterMenu === 'sort'
              ? sortOptions.map((option) => (
                  <Pressable
                    key={option.id}
                    style={({ pressed }) => [
                      styles.dropdownOption,
                      option.id === sortMode && styles.dropdownOptionActive,
                      getPressedStyle(pressed),
                    ]}
                    onPress={() => {
                      setSortMode(option.id);
                      setOpenFilterMenu(null);
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, option.id === sortMode && styles.dropdownOptionTextActive]}>
                      {option.label}
                    </Text>
                    {option.id === sortMode ? <Ionicons name="checkmark" size={16} color={colors.text} /> : null}
                  </Pressable>
                ))
              : null}
            {openFilterMenu === 'condition'
              ? conditionFilters.map((filter) => (
                  <Pressable
                    key={filter.id}
                    style={({ pressed }) => [
                      styles.dropdownOption,
                      filter.id === selectedCondition && styles.dropdownOptionActive,
                      getPressedStyle(pressed),
                    ]}
                    onPress={() => {
                      setSelectedCondition(filter.id);
                      setOpenFilterMenu(null);
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, filter.id === selectedCondition && styles.dropdownOptionTextActive]}>
                      {filter.label}
                    </Text>
                    {filter.id === selectedCondition ? <Ionicons name="checkmark" size={16} color={colors.text} /> : null}
                  </Pressable>
                ))
              : null}
          </View>
        ) : null}
      </View>

      <View style={styles.resultHeader}>
        <View>
          <Text style={styles.resultTitle}>상품</Text>
          <Text style={styles.resultSubtitle}>
            {activeFilterCount > 0 ? `필터 ${activeFilterCount}개 적용` : '판매 상태와 가격을 한눈에 비교해요'}
          </Text>
        </View>
        <Text style={styles.resultCount}>{visibleItems.length.toLocaleString('ko-KR')}개</Text>
      </View>

      {showInitialLoading ? (
        <GridSkeleton itemWidth={gridItemWidth} imageRatio={1.28} />
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {!showInitialLoading && visibleItems.length > 0 ? (
      <View style={[styles.grid, { gap: gridGap }]}>
        {visibleItems.map((item) => {
          const imageUri = imageUriByItemId[item.id];
          const shouldShowImage = Boolean(imageUri && !brokenImageIds[item.id]);

          return (
            <Pressable
              key={item.id}
              style={({ pressed }) => [
                styles.card,
                { width: gridItemWidth },
                item.status === 'sold' && styles.cardSold,
                getPressedStyle(pressed),
              ]}
              onPress={() => router.push(`/marketplace/${item.id}`)}
            >
              <View style={[styles.visualPanel, { height: gridItemWidth * 1.28 }]}>
                {shouldShowImage ? (
                  <Image
                    source={{ uri: imageUri }}
                    style={[styles.itemImage, item.status === 'sold' && styles.itemImageSold]}
                    resizeMode="cover"
                    onError={() => setBrokenImageIds((current) => ({ ...current, [item.id]: true }))}
                  />
                ) : (
                  <ImageFallback label="사진 준비 중" tone="market" style={styles.itemImageFallback} />
                )}
                <View style={styles.visualTopRow}>
                  <View style={[styles.metaChip, item.status === 'sold' && styles.soldChip]}>
                    <Text style={[styles.metaText, item.status === 'sold' && styles.soldChipText]}>
                      {item.status === 'sold' ? '거래 완료' : getMarketplaceConditionLabel(item.condition)}
                    </Text>
                  </View>
                </View>
                {item.status === 'sold' ? (
                  <View style={styles.soldOverlay}>
                    <View style={styles.soldOverlayBadge}>
                      <Ionicons name="checkmark" size={15} color={colors.text} />
                      <Text style={styles.soldOverlayText}>판매 완료</Text>
                    </View>
                  </View>
                ) : null}
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                <View style={styles.cardMetaRow}>
                  <Text style={styles.cardPrice}>{formatCurrencyAmount(item.price, item.currency)}</Text>
                  {item.status === 'active' ? (
                    <View style={styles.tryOnBadge}>
                      <Ionicons name="sparkles-outline" size={10} color={colors.accent} />
                      <Text style={styles.tryOnBadgeText}>피팅</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      ) : null}

      {!showInitialLoading && loadedOnce && !error && visibleItems.length === 0 ? (
        <EmptyState
          title="보여줄 상품이 없어요"
          subtitle="검색어를 줄이거나 판매 상태 필터를 바꿔보세요."
          icon="search-outline"
        />
      ) : null}
    </ScreenScrollView>
    <FloatingActionButton
      accessibilityLabel="마켓 상품 등록"
      icon="add"
      onPress={() => router.push('/marketplace-create')}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cardScrollContent: { paddingBottom: 72 },
  headerIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    marginBottom: spacing.lg,
    gap: 18,
  },
  heroCopy: { gap: 8 },
  heroEyebrow: {
    fontSize: 11,
    ...fontStyles.bold,
    letterSpacing: 1.4,
    color: colors.accent,
  },
  heroTitle: {
    fontSize: 22,
    lineHeight: 28,
    ...fontStyles.bold,
    color: colors.text,
  },
  heroText: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroBadge: {
    minWidth: 96,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  heroBadgeLabel: {
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.muted,
  },
  heroBadgeValue: {
    marginTop: 4,
    fontSize: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  noticeCard: {
    marginBottom: spacing.lg,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  marketHero: {
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.text,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  marketHeroCopy: {
    gap: 7,
  },
  marketHeroEyebrow: {
    ...fontStyles.bold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.2,
    color: 'rgba(255,255,255,0.58)',
  },
  marketHeroTitle: {
    ...fontStyles.bold,
    fontSize: 20,
    lineHeight: 26,
    color: '#fff',
  },
  marketHeroText: {
    ...fontStyles.regular,
    fontSize: 12,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.72)',
  },
  marketHeroActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  marketHeroChip: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.86)',
    paddingHorizontal: spacing.md,
  },
  marketHeroChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  marketHeroChipText: {
    ...fontStyles.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  marketHeroChipTextActive: {
    color: '#fff',
  },
  marketTools: {
    marginBottom: spacing.sm,
    gap: 7,
  },
  searchBox: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
  },
  searchInput: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    paddingVertical: 0,
    fontSize: 14,
    color: colors.text,
  },
  searchClearButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterControlRow: {
    flexDirection: 'row',
    gap: 7,
  },
  filterControl: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
  },
  filterControlActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  filterControlOpen: {
    borderColor: colors.text,
  },
  filterControlText: {
    ...fontStyles.bold,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  filterControlTextActive: {
    color: '#fff',
  },
  dropdownMenu: {
    marginTop: 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    ...shadows.soft,
  },
  dropdownOption: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  dropdownOptionActive: {
    backgroundColor: colors.surfaceMuted,
  },
  dropdownOptionText: {
    ...fontStyles.regular,
    fontSize: 13,
    color: colors.textSoft,
  },
  dropdownOptionTextActive: {
    color: colors.text,
    ...fontStyles.bold,
  },
  resultHeader: {
    marginTop: 0,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  resultTitle: {
    ...fontStyles.bold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.text,
  },
  resultSubtitle: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  resultCount: {
    ...fontStyles.bold,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  loadingCard: {
    marginBottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: { fontSize: 13, color: colors.muted },
  errorText: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.danger },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  card: {
    minHeight: 190,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  cardSold: {
    opacity: 0.94,
  },
  visualPanel: {
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
    borderRadius: radius.sm,
  },
  itemImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceMuted,
  },
  itemImageSold: {
    opacity: 0.58,
  },
  itemImageFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surfaceSoft,
  },
  itemImageFallbackText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  visualTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'flex-end',
    padding: 5,
    zIndex: 2,
  },
  soldOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17,24,39,0.22)',
    zIndex: 1,
  },
  soldOverlayBadge: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  soldOverlayText: {
    color: colors.text,
    fontSize: 13,
    ...fontStyles.bold,
  },
  cardBody: {
    minHeight: 58,
    paddingTop: 7,
    gap: 4,
    justifyContent: 'space-between',
  },
  cardTitle: {
    ...fontStyles.regular,
    minHeight: 32,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  cardPrice: {
    ...fontStyles.bold,
    fontSize: 13,
    color: colors.text,
    lineHeight: 17,
    marginTop: 2,
  },
  cardMetaRow: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  tryOnBadge: {
    minHeight: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 6,
  },
  tryOnBadgeText: {
    ...fontStyles.bold,
    fontSize: 9,
    lineHeight: 12,
    color: colors.accent,
  },
  metaChip: {
    minHeight: 22,
    justifyContent: 'center',
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  metaText: { ...fontStyles.bold, fontSize: 10, lineHeight: 13, color: colors.text },
  soldChip: { backgroundColor: 'rgba(17,24,39,0.9)' },
  soldChipText: { ...fontStyles.bold, color: '#fff' },
});
