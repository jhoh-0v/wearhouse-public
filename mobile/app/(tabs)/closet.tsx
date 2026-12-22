import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenScrollView } from '../../src/components/screen';
import {
  EmptyState,
  ErrorBanner,
  FloatingActionButton,
  GridSkeleton,
  ImageFallback,
  ScreenHeader,
  getPressedStyle,
} from '../../src/components/ui';
import { deleteClothingItem, getClothingItems, getMarketplaceItems } from '../../src/services/api';
import { getClothingCategoryLabel } from '../../src/services/clothing-labels';
import { getClothingColorLabel } from '../../src/services/clothing-colors';
import {
  buildClothingFilterGroups,
  buildClothingFilterOptions,
  clothingItemMatchesActiveFilters,
  clothingItemMatchesSearch,
  toggleClothingFilterSelection,
} from '../../src/services/clothing-filtering';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../../src/services/media-url';
import {
  DEFAULT_SALE_STATUS_FILTERS,
  LINKED_MARKETPLACE_STATUSES,
  SALE_STATUS_FILTER_ORDER,
  type SaleStatusFilter,
  getSaleStatusFilterLabel,
  getSaleStatusFromMarketplaceStatus,
  saleStatusFiltersMatchDefault,
  saleStatusMatchesFilters,
  toggleSaleStatusFilter,
} from '../../src/services/sale-status-filtering';
import type { ClothingCategory, ClothingItem, MarketplaceStatus } from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import {
  useResponsiveLayout,
} from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

const UPLOAD_GUIDE_MESSAGE = [
  '1. 옷 전체가 화면 안에 들어오도록 정면에서 촬영해 주세요.',
  '2. 손, 가방, 머리카락, 다른 물건이 옷을 가리지 않게 해 주세요.',
  '3. 옷과 색이 다른 단순한 배경에서 촬영해 주세요.',
  '4. 기장, 앞면, 디테일이 잘 보이도록 촬영해 주세요.',
  '5. 옷 한 벌만 크게 촬영해 주세요.',
].join('\n\n');
const CLOSET_PAGE_SIZE = 100;

function getMarketplaceStatusLabel(status: MarketplaceStatus) {
  switch (status) {
    case 'draft':
      return '등록 대기';
    case 'active':
      return '판매 중';
    case 'reserved':
      return '예약 중';
    case 'sold':
      return '판매 완료';
    case 'removed':
      return '판매 내림';
  }
}

function getItemTitle(item: ClothingItem) {
  if (item.title?.trim()) {
    return item.title.trim();
  }

  const parts = [
    item.brand,
    getClothingColorLabel(item.color),
    getClothingCategoryLabel(item.category),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : '이름 없는 옷';
}

function getCategoryLabel(value: ClothingCategory) {
  return getClothingCategoryLabel(value);
}

async function getAllClothingItems(accessToken: string) {
  const firstPage = await getClothingItems(accessToken, {
    page: 1,
    page_size: CLOSET_PAGE_SIZE,
  });
  const totalPages = firstPage.pagination.total_pages;

  if (totalPages <= 1) {
    return firstPage.items;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      getClothingItems(accessToken, {
        page: index + 2,
        page_size: CLOSET_PAGE_SIZE,
      })
    )
  );

  return [firstPage, ...remainingPages].flatMap((response) => response.items);
}

export default function ClosetScreen() {
  const router = useRouter();
  const { deletedItemId } = useLocalSearchParams<{ deletedItemId?: string | string[] }>();
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation, showDialog } = useConfirmationDialog();
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [activeClosetFilterIds, setActiveClosetFilterIds] = useState<string[]>([]);
  const [activeSaleStatusFilters, setActiveSaleStatusFilters] = useState<SaleStatusFilter[]>(DEFAULT_SALE_STATUS_FILTERS);
  const [closetSearchQuery, setClosetSearchQuery] = useState('');
  const [closetFilterSheetVisible, setClosetFilterSheetVisible] = useState(false);
  const [imageUriByItemId, setImageUriByItemId] = useState<Record<string, string>>({});
  const [locallyDeletedItemIds, setLocallyDeletedItemIds] = useState<string[]>([]);
  const [marketplaceStatusByItemId, setMarketplaceStatusByItemId] = useState<Record<string, MarketplaceStatus>>({});
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  useEffect(() => {
    const nextDeletedItemId = Array.isArray(deletedItemId) ? deletedItemId[0] : deletedItemId;

    if (!nextDeletedItemId) {
      return;
    }

    setLocallyDeletedItemIds((current) =>
      current.includes(nextDeletedItemId) ? current : [...current, nextDeletedItemId]
    );
    setItems((current) => current.filter((item) => item.id !== nextDeletedItemId));
    setMarketplaceStatusByItemId((current) => {
      const { [nextDeletedItemId]: _deletedStatus, ...remainingStatuses } = current;
      return remainingStatuses;
    });
  }, [deletedItemId]);

  const loadItems = useCallback(async () => {
    if (!accessToken) {
      setItems([]);
      setImageUriByItemId({});
      setMarketplaceStatusByItemId({});
      setLoadedOnce(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const clothingItems = await getAllClothingItems(accessToken);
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
      let nextMarketplaceStatusByItemId: Record<string, MarketplaceStatus> = {};

      if (user?.id) {
        try {
          const listingResponses = await Promise.all(
            LINKED_MARKETPLACE_STATUSES.map((status) =>
              getMarketplaceItems(accessToken, {
                page: 1,
                page_size: 100,
                seller_user_id: user.id,
                status,
              })
            )
          );
          nextMarketplaceStatusByItemId = Object.fromEntries(
            listingResponses
              .flatMap((listingResponse) => listingResponse.items)
              .map((listing) => [listing.clothing_item_id, listing.status])
          );
        } catch {
          nextMarketplaceStatusByItemId = {};
        }
      }

      const locallyDeletedItemIdSet = new Set(locallyDeletedItemIds);

      setItems(clothingItems.filter((item) => !locallyDeletedItemIdSet.has(item.id)));
      setImageUriByItemId(
        Object.fromEntries(
          imageUriEntries.filter((entry): entry is readonly [string, string] => entry !== null)
        )
      );
      setMarketplaceStatusByItemId(
        Object.fromEntries(
          Object.entries(nextMarketplaceStatusByItemId).filter(([itemId]) => !locallyDeletedItemIdSet.has(itemId))
        )
      );
      setLoadedOnce(true);
    } catch (nextError) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(nextError, '옷장 목록을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locallyDeletedItemIds, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadItems();
    }, [loadItems])
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        setSelectionMode(false);
        setSelectedItemIds([]);
      };
    }, [])
  );

  const closetFilterOptions = useMemo(() => buildClothingFilterOptions(items), [items]);
  const closetFilterGroups = useMemo(
    () => buildClothingFilterGroups(closetFilterOptions),
    [closetFilterOptions]
  );
  const availableClosetFilterIds = useMemo(
    () => new Set(closetFilterOptions.map((option) => option.id)),
    [closetFilterOptions]
  );
  const activeClosetFilterIdSet = useMemo(
    () => new Set(activeClosetFilterIds),
    [activeClosetFilterIds]
  );
  const activeClosetFilterOptions = useMemo(
    () => closetFilterOptions.filter((option) => activeClosetFilterIdSet.has(option.id)),
    [activeClosetFilterIdSet, closetFilterOptions]
  );
  const activeSaleStatusFilterSet = useMemo(
    () => new Set(activeSaleStatusFilters),
    [activeSaleStatusFilters]
  );
  const saleStatusFilterOptions = useMemo(
    () =>
      SALE_STATUS_FILTER_ORDER.map((filter) => ({
        id: filter,
        label: getSaleStatusFilterLabel(filter),
        count: items.filter(
          (item) => getSaleStatusFromMarketplaceStatus(marketplaceStatusByItemId[item.id]) === filter
        ).length,
      })),
    [items, marketplaceStatusByItemId]
  );
  const activeSaleStatusFilterOptions = useMemo(
    () => saleStatusFilterOptions.filter((option) => activeSaleStatusFilterSet.has(option.id)),
    [activeSaleStatusFilterSet, saleStatusFilterOptions]
  );
  const hasCustomSaleStatusFilter = !saleStatusFiltersMatchDefault(activeSaleStatusFilters);
  const filteredItems = useMemo(() => {
    return items.filter(
      (item) =>
        saleStatusMatchesFilters(
          getSaleStatusFromMarketplaceStatus(marketplaceStatusByItemId[item.id]),
          activeSaleStatusFilterSet
        ) &&
        clothingItemMatchesActiveFilters(item, activeClosetFilterIdSet, activeClosetFilterIds.length) &&
        clothingItemMatchesSearch(item, closetSearchQuery)
    );
  }, [
    activeClosetFilterIdSet,
    activeClosetFilterIds.length,
    activeSaleStatusFilterSet,
    closetSearchQuery,
    items,
    marketplaceStatusByItemId,
  ]);

  const gridGap = 8;
  const gridItemWidth = Math.floor((layout.width - layout.screenPadding * 2 - gridGap * 2) / 3);
  const selectedItemIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const allFilteredItemsSelected = filteredItems.length > 0 && filteredItems.every((item) => selectedItemIdSet.has(item.id));
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && items.length === 0;
  const hasActiveClosetSearch = closetSearchQuery.trim().length > 0;
  const activeFilterCount = activeClosetFilterIds.length + (hasCustomSaleStatusFilter ? 1 : 0);
  const hasActiveClosetRefinement = hasActiveClosetSearch || activeClosetFilterIds.length > 0 || hasCustomSaleStatusFilter;
  const canRevealSoldItems =
    !activeSaleStatusFilterSet.has('sold') &&
    items.some((item) => getSaleStatusFromMarketplaceStatus(marketplaceStatusByItemId[item.id]) === 'sold');

  useEffect(() => {
    setActiveClosetFilterIds((current) =>
      current.filter((filterId) => availableClosetFilterIds.has(filterId))
    );
  }, [availableClosetFilterIds]);

  const handleToggleClosetFilter = (filterId: string) => {
    setActiveClosetFilterIds((current) => toggleClothingFilterSelection(current, filterId));
  };

  const handleToggleSaleStatusFilter = (filter: SaleStatusFilter) => {
    setActiveSaleStatusFilters((current) => toggleSaleStatusFilter(current, filter));
  };

  const revealSoldItems = () => {
    setActiveSaleStatusFilters((current) =>
      current.includes('sold') ? current : toggleSaleStatusFilter(current, 'sold')
    );
  };

  const clearClosetRefinements = () => {
    setClosetSearchQuery('');
    setActiveClosetFilterIds([]);
    setActiveSaleStatusFilters(DEFAULT_SALE_STATUS_FILTERS);
  };

  const openUploadGuide = async () => {
    const confirmed = await showConfirmation({
      title: '사진을 준비할까요?',
      body: UPLOAD_GUIDE_MESSAGE,
      confirmLabel: '촬영하기',
      icon: 'camera-outline',
    });

    if (confirmed) {
      router.push('/closet-upload');
    }
  };

  const toggleSelection = (itemId: string) => {
    setSelectedItemIds((current) => {
      return current.includes(itemId)
        ? current.filter((selectedItemId) => selectedItemId !== itemId)
        : [...current, itemId];
    });
  };

  const enterSelectionMode = (itemId: string) => {
    setSelectionMode(true);
    setSelectedItemIds((current) => (current.includes(itemId) ? current : [...current, itemId]));
  };

  const clearSelection = () => {
    setSelectionMode(false);
    setSelectedItemIds([]);
  };

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (closetFilterSheetVisible) {
          setClosetFilterSheetVisible(false);
          return true;
        }

        if (selectionMode) {
          clearSelection();
          return true;
        }

        return false;
      });

      return () => backHandler.remove();
    }, [closetFilterSheetVisible, selectionMode])
  );

  const toggleSelectAllFilteredItems = () => {
    if (allFilteredItemsSelected) {
      setSelectedItemIds([]);
      return;
    }

    setSelectionMode(true);
    setSelectedItemIds(filteredItems.map((item) => item.id));
  };

  const deleteSelectedItems = async () => {
    if (!accessToken || selectedItemIds.length === 0 || deletingSelected) {
      return;
    }

    setDeletingSelected(true);
    setError(null);

    const selectedIds = [...selectedItemIds];
    const deletedIds: string[] = [];
    const failures: string[] = [];

    for (const itemId of selectedIds) {
      const targetItem = items.find((item) => item.id === itemId);

      try {
        await deleteClothingItem(accessToken, itemId);
        deletedIds.push(itemId);
      } catch (nextError) {
        failures.push(`${targetItem ? getItemTitle(targetItem) : '선택한 옷'}: ${getApiErrorMessage(nextError, '삭제하지 못했어요.')}`);
      }
    }

    if (deletedIds.length > 0) {
      setLocallyDeletedItemIds((current) => Array.from(new Set([...current, ...deletedIds])));
      setItems((current) => current.filter((item) => !deletedIds.includes(item.id)));
      setMarketplaceStatusByItemId((current) =>
        Object.fromEntries(Object.entries(current).filter(([itemId]) => !deletedIds.includes(itemId)))
      );
    }

    setSelectedItemIds((current) => current.filter((itemId) => !deletedIds.includes(itemId)));
    if (selectedIds.length === deletedIds.length) {
      clearSelection();
    }

    setDeletingSelected(false);

    if (failures.length > 0) {
      await showDialog({
        title: '일부 옷을 삭제하지 못했어요',
        body: [
          `${deletedIds.length}개 삭제 / ${failures.length}개 실패`,
          '',
          ...failures.slice(0, 4),
          failures.length > 4 ? `외 ${failures.length - 4}개` : '',
        ].filter(Boolean).join('\n'),
        tone: 'warning',
        icon: 'information-circle-outline',
        cancelKey: 'ok',
        actions: [{ key: 'ok', label: '확인', tone: 'primary', cancel: true }],
      });
    }
  };

  const confirmDeleteSelectedItems = async () => {
    if (selectedItemIds.length === 0) {
      return;
    }

    const confirmed = await showConfirmation({
      title: '선택한 옷을 삭제할까요?',
      body: `${selectedItemIds.length}개 옷이 옷장에서 사라져요. 코디, 게시글, 마켓에 연결된 옷은 삭제할 수 없을 수 있어요.`,
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (confirmed) {
      void deleteSelectedItems();
    }
  };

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
        title="옷장"
        subtitle="사진, 색상, 판매 상태를 한눈에 봐요."
        eyebrow="CLOSET"
      />

      {!isAuthenticated ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>로그인이 필요해요</Text>
          <Text style={styles.noticeText}>로그인 후 내 옷을 추가하고 정리해요.</Text>
        </View>
      ) : null}

      <View style={styles.filterToolbar}>
        <View style={styles.filterToolbarHeader}>
          <View style={styles.filterToolbarCopy}>
            <Text style={styles.filterTitle}>옷장 필터</Text>
            <Text style={styles.filterSummaryText}>
              {hasActiveClosetRefinement
                ? `전체 ${items.length}개 중 ${filteredItems.length}개`
                : `${filteredItems.length}개 옷을 사진으로 볼 수 있어요`}
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.filterButton,
              activeFilterCount > 0 && styles.filterButtonActive,
              getPressedStyle(pressed, closetFilterOptions.length === 0 && items.length === 0),
            ]}
            onPress={() => setClosetFilterSheetVisible(true)}
            disabled={closetFilterOptions.length === 0 && items.length === 0}
          >
            <Ionicons
              name="filter-outline"
              size={16}
              color={activeFilterCount > 0 ? '#fff' : colors.text}
            />
            <Text
              style={[
                styles.filterButtonText,
                activeFilterCount > 0 && styles.filterButtonTextActive,
              ]}
            >
              필터{activeFilterCount > 0 ? ` ${activeFilterCount}` : ''}
            </Text>
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={closetSearchQuery}
            onChangeText={setClosetSearchQuery}
            placeholder="옷 검색"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {closetSearchQuery.trim().length > 0 ? (
            <Pressable
              accessibilityLabel="옷장 검색어 지우기"
              style={styles.searchClearButton}
              onPress={() => setClosetSearchQuery('')}
            >
              <Ionicons name="close" size={15} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        {activeClosetFilterOptions.length > 0 || hasCustomSaleStatusFilter ? (
          <View style={styles.activeFilterWrap}>
            {hasCustomSaleStatusFilter
              ? activeSaleStatusFilterOptions.map((option) => (
                  <Pressable
                    key={`sale:${option.id}`}
                    style={({ pressed }) => [styles.activeFilterChip, getPressedStyle(pressed)]}
                    onPress={() => handleToggleSaleStatusFilter(option.id)}
                  >
                    <Text style={styles.activeFilterText}>{option.label}</Text>
                    <Ionicons name="close" size={13} color={colors.text} />
                  </Pressable>
                ))
              : null}
            {activeClosetFilterOptions.map((option) => (
              <Pressable
                key={option.id}
                style={({ pressed }) => [styles.activeFilterChip, getPressedStyle(pressed)]}
                onPress={() => handleToggleClosetFilter(option.id)}
              >
                <Text style={styles.activeFilterText}>{option.label}</Text>
                <Ionicons name="close" size={13} color={colors.text} />
              </Pressable>
            ))}
            <Pressable
              style={({ pressed }) => [styles.clearFilterButton, getPressedStyle(pressed)]}
              onPress={() => setActiveClosetFilterIds([])}
            >
              <Text style={styles.clearFilterText}>초기화</Text>
            </Pressable>
          </View>
        ) : null}

        {hasActiveClosetRefinement ? (
          <View style={styles.refinementSummaryCard}>
            <View style={styles.refinementSummaryCopy}>
              <Text style={styles.refinementSummaryTitle}>{filteredItems.length.toLocaleString('ko-KR')}개 결과</Text>
              <Text style={styles.refinementSummaryText} numberOfLines={1}>
                {[
                  hasActiveClosetSearch ? `"${closetSearchQuery.trim()}"` : null,
                  activeFilterCount > 0 ? `필터 ${activeFilterCount}개` : null,
                ].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="옷장 검색과 필터 초기화"
              style={({ pressed }) => [styles.refinementClearButton, getPressedStyle(pressed)]}
              onPress={clearClosetRefinements}
            >
              <Text style={styles.refinementClearText}>전체 보기</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {showInitialLoading ? (
        <GridSkeleton itemWidth={gridItemWidth} imageRatio={1.24} />
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {selectionMode ? (
        <View style={styles.selectionToolbar}>
          <View style={styles.selectionCopy}>
            <Text style={styles.selectionTitle}>{selectedItemIds.length}개 선택</Text>
            <Text style={styles.selectionSubtitle}>탭해서 선택을 조정할 수 있어요.</Text>
          </View>
          <View style={styles.selectionActions}>
            <Pressable
              style={({ pressed }) => [styles.selectionGhostButton, getPressedStyle(pressed)]}
              onPress={toggleSelectAllFilteredItems}
              disabled={deletingSelected || filteredItems.length === 0}
            >
              <Text style={styles.selectionGhostText}>{allFilteredItemsSelected ? '전체 해제' : '전체 선택'}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.selectionDangerButton, getPressedStyle(pressed, deletingSelected)]}
              onPress={confirmDeleteSelectedItems}
              disabled={deletingSelected || selectedItemIds.length === 0}
            >
              <Text style={styles.selectionDangerText}>{deletingSelected ? '삭제 중' : '삭제'}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="선택 모드 종료"
              style={({ pressed }) => [styles.selectionIconButton, getPressedStyle(pressed, deletingSelected)]}
              onPress={clearSelection}
              disabled={deletingSelected}
            >
              <Ionicons name="close" size={17} color={colors.text} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {!showInitialLoading && filteredItems.length > 0 ? (
      <View style={[styles.grid, { gap: gridGap }]}>
        {filteredItems.map((item) => {
          const imageUri = imageUriByItemId[item.id] ?? null;
          const marketplaceStatus = marketplaceStatusByItemId[item.id];
          const selected = selectedItemIdSet.has(item.id);

          return (
            <Pressable
              key={item.id}
              style={({ pressed }) => [
                styles.card,
                { width: gridItemWidth },
                selected && styles.cardSelected,
                getPressedStyle(pressed),
              ]}
              onPress={() =>
                selectionMode
                  ? toggleSelection(item.id)
                  : router.push({ pathname: '/closet/[id]', params: { id: item.id } })
              }
              onLongPress={() => enterSelectionMode(item.id)}
              delayLongPress={260}
            >
              {imageUri ? (
                <Image
                  source={{ uri: imageUri }}
                  style={[styles.thumb, { height: gridItemWidth * 1.24 }]}
                  resizeMode="contain"
                />
              ) : (
                <ImageFallback
                  label=""
                  icon="shirt-outline"
                  tone="closet"
                  style={[styles.thumb, styles.thumbFallback, { height: gridItemWidth * 1.24 }]}
                />
              )}
              {marketplaceStatus ? (
                <View
                  style={[
                    styles.saleBadge,
                    marketplaceStatus === 'active' && styles.saleBadgeActive,
                    marketplaceStatus === 'sold' && styles.saleBadgeSold,
                    marketplaceStatus === 'reserved' && styles.saleBadgeReserved,
                    marketplaceStatus === 'draft' && styles.saleBadgeDraft,
                  ]}
                >
                  <Text style={styles.saleBadgeText}>{getMarketplaceStatusLabel(marketplaceStatus)}</Text>
                </View>
              ) : null}
              {selectionMode ? (
                <View style={[styles.selectionCheck, selected && styles.selectionCheckActive]}>
                  {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                </View>
              ) : null}

              <View style={styles.body}>
                <Text style={styles.title} numberOfLines={2}>{getItemTitle(item)}</Text>
                <Text style={styles.meta} numberOfLines={1}>{getCategoryLabel(item.category)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      ) : null}

      {!showInitialLoading && loadedOnce && !error && filteredItems.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? '옷장이 비어 있어요' : '조건에 맞는 옷이 없어요'}
          subtitle={items.length === 0 ? '사진을 올리면 색상과 카테고리까지 정리해요.' : '검색어를 줄이거나 필터를 바꿔보세요.'}
          icon="shirt-outline"
          actionLabel={items.length === 0 ? '옷 추가' : hasActiveClosetRefinement ? '전체 보기' : canRevealSoldItems ? '판매 완료 보기' : undefined}
          onAction={items.length === 0 ? openUploadGuide : hasActiveClosetRefinement ? clearClosetRefinements : canRevealSoldItems ? revealSoldItems : undefined}
        />
      ) : null}
      </ScreenScrollView>

      <FloatingActionButton
        accessibilityLabel="사진으로 옷 추가"
        onPress={openUploadGuide}
      />

      <Modal
        transparent
        visible={closetFilterSheetVisible}
        animationType="slide"
        onRequestClose={() => setClosetFilterSheetVisible(false)}
      >
        <View style={styles.filterModalRoot}>
          <Pressable
            style={styles.filterModalBackdrop}
            onPress={() => setClosetFilterSheetVisible(false)}
          />
          <View style={styles.filterSheet}>
            <View style={styles.filterHandle} />
            <View style={styles.filterSheetHeader}>
              <View>
                <Text style={styles.filterSheetTitle}>옷장 필터</Text>
                <Text style={styles.filterSheetSubtitle}>판매 상태와 속성으로 좁혀요.</Text>
              </View>
              <Pressable
                style={styles.filterResetButton}
                onPress={clearClosetRefinements}
                disabled={!hasActiveClosetRefinement}
              >
                <Text style={styles.filterResetText}>초기화</Text>
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.filterGroupList}
            >
              <View style={styles.filterGroup}>
                <Text style={styles.filterGroupTitle}>판매 상태</Text>
                <View style={styles.filterChipWrap}>
                  {saleStatusFilterOptions.map((option) => {
                    const active = activeSaleStatusFilterSet.has(option.id);

                    return (
                      <Pressable
                        key={option.id}
                        style={[styles.filterChip, active && styles.filterChipActive]}
                        onPress={() => handleToggleSaleStatusFilter(option.id)}
                      >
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
              {closetFilterGroups.map((group) => (
                <View key={group.label} style={styles.filterGroup}>
                  <Text style={styles.filterGroupTitle}>{group.label}</Text>
                  <View style={styles.filterChipWrap}>
                    {group.options.map((option) => {
                      const active = activeClosetFilterIdSet.has(option.id);

                      return (
                        <Pressable
                          key={option.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => handleToggleClosetFilter(option.id)}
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
              onPress={() => setClosetFilterSheetVisible(false)}
            >
              <Text style={styles.filterDoneText}>적용</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cardScrollContent: { paddingBottom: 72 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
    gap: 12,
  },
  headerCopy: { flex: 1, paddingRight: 8 },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 29,
  },
  logo: { ...fontStyles.bold, fontSize: 24, lineHeight: 29, color: colors.text },
  inlineCount: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  headerSubtitle: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  floatingAddButton: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.lg,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { ...fontStyles.regular, marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  filterToolbar: {
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  filterToolbarHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  filterToolbarCopy: {
    flex: 1,
    minWidth: 0,
  },
  filterTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  filterSummaryText: {
    ...fontStyles.regular,
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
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
    ...fontStyles.bold,
    fontSize: 12,
    color: colors.text,
  },
  filterButtonTextActive: {
    color: '#fff',
  },
  searchBox: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    fontSize: 13,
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
  activeFilterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.text,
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
  refinementSummaryCard: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  refinementSummaryCopy: {
    flex: 1,
    minWidth: 0,
  },
  refinementSummaryTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  refinementSummaryText: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  refinementClearButton: {
    minHeight: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  refinementClearText: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: '#fff',
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.soft,
  },
  loadingText: { fontSize: 13, color: colors.muted },
  errorText: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.danger },
  selectionToolbar: {
    marginBottom: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    ...shadows.soft,
  },
  selectionCopy: { flex: 1, minWidth: 0 },
  selectionTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  selectionSubtitle: {
    ...fontStyles.regular,
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  selectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  selectionGhostButton: {
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  selectionGhostText: {
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.text,
  },
  selectionDangerButton: {
    minHeight: 34,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  selectionDangerText: {
    ...fontStyles.bold,
    fontSize: 11,
    color: '#fff',
  },
  selectionIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  grid: {
    marginTop: spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  cardSelected: {
    opacity: 0.86,
  },
  thumb: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
  },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  saleBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.84)',
  },
  saleBadgeActive: { backgroundColor: colors.success },
  saleBadgeSold: { backgroundColor: colors.danger },
  saleBadgeReserved: { backgroundColor: '#2563eb' },
  saleBadgeDraft: { backgroundColor: '#92400e' },
  saleBadgeText: { ...fontStyles.bold, fontSize: 10, color: '#fff' },
  selectionCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.86)',
    backgroundColor: 'rgba(17, 24, 39, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCheckActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  body: { paddingTop: 7, gap: 3 },
  title: { ...fontStyles.bold, minHeight: 34, fontSize: 12, lineHeight: 16, color: colors.text },
  meta: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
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
