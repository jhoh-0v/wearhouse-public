import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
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
import { deleteOutfit, getClothingItems, getMarketplaceItems, getOutfits, resolveBackendMediaUrl } from '../../src/services/api';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl, resolveRenderableMediaUrl } from '../../src/services/media-url';
import {
  DEFAULT_SALE_STATUS_FILTERS,
  LINKED_MARKETPLACE_STATUSES,
  SALE_STATUS_FILTER_ORDER,
  type SaleStatusFilter,
  getSaleStatusFilterLabel,
  getSaleStatusFromMarketplaceStatuses,
  saleStatusMatchesFilters,
  toggleSaleStatusFilter,
} from '../../src/services/sale-status-filtering';
import type { ClothingItem, MarketplaceStatus, Outfit } from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import {
  useResponsiveLayout,
} from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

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

export default function OutfitsScreen() {
  const router = useRouter();
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation, showDialog } = useConfirmationDialog();
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [clothingItems, setClothingItems] = useState<ClothingItem[]>([]);
  const [marketplaceStatusByClothingItemId, setMarketplaceStatusByClothingItemId] = useState<Record<string, MarketplaceStatus>>({});
  const [activeSaleStatusFilters, setActiveSaleStatusFilters] = useState<SaleStatusFilter[]>(DEFAULT_SALE_STATUS_FILTERS);
  const [previewImageUriByAssetId, setPreviewImageUriByAssetId] = useState<Record<string, string>>({});
  const [imageUriByClothingItemId, setImageUriByClothingItemId] = useState<Record<string, string>>({});
  const [brokenImageOutfitIds, setBrokenImageOutfitIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedOutfitIds, setSelectedOutfitIds] = useState<string[]>([]);

  const loadOutfits = useCallback(async () => {
    if (!accessToken) {
      setOutfits([]);
      setClothingItems([]);
      setMarketplaceStatusByClothingItemId({});
      setPreviewImageUriByAssetId({});
      setImageUriByClothingItemId({});
      setBrokenImageOutfitIds({});
      setLoadedOnce(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const outfitResponse = await getOutfits(accessToken, { page: 1, page_size: 50 });
      const clothingItemIds = Array.from(
        new Set(outfitResponse.items.flatMap((outfit) => outfit.clothing_item_ids))
      );
      const nextClothingItems = await getReferencedClothingItems(accessToken, clothingItemIds);
      const previewAssetIds = Array.from(
        new Set(
          outfitResponse.items
            .map((outfit) => outfit.preview_media_asset_id)
            .filter((mediaAssetId): mediaAssetId is string => Boolean(mediaAssetId))
        )
      );
      const previewAssetEntries = await Promise.all(
        previewAssetIds.map(async (mediaAssetId) => {
          try {
            const imageUri = await resolveMediaAssetRenderableUrl(accessToken, mediaAssetId);
            return imageUri ? ([mediaAssetId, imageUri] as const) : null;
          } catch {
            return null;
          }
        })
      );
      const clothingImageEntries = await Promise.all(
        nextClothingItems.map(async (item) => {
          try {
            const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
            return imageUri ? ([item.id, imageUri] as const) : null;
          } catch {
            return null;
          }
        })
      );
      let nextMarketplaceStatusByClothingItemId: Record<string, MarketplaceStatus> = {};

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

          nextMarketplaceStatusByClothingItemId = Object.fromEntries(
            listingResponses
              .flatMap((listingResponse) => listingResponse.items)
              .map((listing) => [listing.clothing_item_id, listing.status])
          );
        } catch {
          nextMarketplaceStatusByClothingItemId = {};
        }
      }

      setOutfits(outfitResponse.items);
      setClothingItems(nextClothingItems);
      setMarketplaceStatusByClothingItemId(nextMarketplaceStatusByClothingItemId);
      setBrokenImageOutfitIds({});
      setPreviewImageUriByAssetId(
        Object.fromEntries(previewAssetEntries.filter((entry): entry is readonly [string, string] => entry !== null))
      );
      setImageUriByClothingItemId(
        Object.fromEntries(clothingImageEntries.filter((entry): entry is readonly [string, string] => entry !== null))
      );
      setLoadedOnce(true);
    } catch (nextError) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(nextError, '코디 목록을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, user?.id]);

  const clothingItemMap = useMemo(
    () => new Map(clothingItems.map((item) => [item.id, item])),
    [clothingItems]
  );

  useFocusEffect(
    useCallback(() => {
      void loadOutfits();
    }, [loadOutfits])
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        setSelectionMode(false);
        setSelectedOutfitIds([]);
      };
    }, [])
  );

  const gridGap = 8;
  const gridItemWidth = Math.floor((layout.width - layout.screenPadding * 2 - gridGap * 2) / 3);
  const outfitImageHeight = gridItemWidth * 1.75;
  const activeSaleStatusFilterSet = useMemo(
    () => new Set(activeSaleStatusFilters),
    [activeSaleStatusFilters]
  );
  const getOutfitSaleStatus = useCallback(
    (outfit: Outfit) =>
      getSaleStatusFromMarketplaceStatuses(
        outfit.clothing_item_ids.map((clothingItemId) => marketplaceStatusByClothingItemId[clothingItemId])
      ),
    [marketplaceStatusByClothingItemId]
  );
  const saleStatusFilterOptions = useMemo(
    () =>
      SALE_STATUS_FILTER_ORDER.map((filter) => ({
        id: filter,
        label: getSaleStatusFilterLabel(filter),
        count: outfits.filter((outfit) => getOutfitSaleStatus(outfit) === filter).length,
      })),
    [getOutfitSaleStatus, outfits]
  );
  const filteredOutfits = useMemo(
    () => outfits.filter((outfit) => saleStatusMatchesFilters(getOutfitSaleStatus(outfit), activeSaleStatusFilterSet)),
    [activeSaleStatusFilterSet, getOutfitSaleStatus, outfits]
  );
  const selectedOutfitIdSet = useMemo(() => new Set(selectedOutfitIds), [selectedOutfitIds]);
  const filteredOutfitIdSet = useMemo(
    () => new Set(filteredOutfits.map((outfit) => outfit.id)),
    [filteredOutfits]
  );
  const allOutfitsSelected = filteredOutfits.length > 0 && filteredOutfits.every((outfit) => selectedOutfitIdSet.has(outfit.id));
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && outfits.length === 0;
  const canRevealSoldOutfits =
    !activeSaleStatusFilterSet.has('sold') && outfits.some((outfit) => getOutfitSaleStatus(outfit) === 'sold');

  useEffect(() => {
    setSelectedOutfitIds((current) => current.filter((outfitId) => filteredOutfitIdSet.has(outfitId)));
  }, [filteredOutfitIdSet]);

  const toggleSelection = (outfitId: string) => {
    setSelectedOutfitIds((current) => {
      return current.includes(outfitId)
        ? current.filter((selectedOutfitId) => selectedOutfitId !== outfitId)
        : [...current, outfitId];
    });
  };

  const enterSelectionMode = (outfitId: string) => {
    setSelectionMode(true);
    setSelectedOutfitIds((current) => (current.includes(outfitId) ? current : [...current, outfitId]));
  };

  const clearSelection = () => {
    setSelectionMode(false);
    setSelectedOutfitIds([]);
  };

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (selectionMode) {
          setSelectionMode(false);
          setSelectedOutfitIds([]);
          return true;
        }

        return false;
      });

      return () => backHandler.remove();
    }, [selectionMode])
  );

  const toggleSelectAllOutfits = () => {
    if (allOutfitsSelected) {
      setSelectedOutfitIds([]);
      return;
    }

    setSelectionMode(true);
    setSelectedOutfitIds(filteredOutfits.map((outfit) => outfit.id));
  };

  const handleToggleSaleStatusFilter = (filter: SaleStatusFilter) => {
    setActiveSaleStatusFilters((current) => toggleSaleStatusFilter(current, filter));
  };

  const revealSoldOutfits = () => {
    setActiveSaleStatusFilters((current) =>
      current.includes('sold') ? current : toggleSaleStatusFilter(current, 'sold')
    );
  };

  const deleteSelectedOutfits = async () => {
    if (!accessToken || selectedOutfitIds.length === 0 || deletingSelected) {
      return;
    }

    setDeletingSelected(true);
    setError(null);

    const selectedIds = [...selectedOutfitIds];
    const deletedIds: string[] = [];
    const failures: string[] = [];

    for (const outfitId of selectedIds) {
      const targetOutfit = outfits.find((outfit) => outfit.id === outfitId);

      try {
        await deleteOutfit(accessToken, outfitId);
        deletedIds.push(outfitId);
      } catch (nextError) {
        failures.push(`${targetOutfit?.name?.trim() || '선택한 코디'}: ${getApiErrorMessage(nextError, '삭제하지 못했어요.')}`);
      }
    }

    if (deletedIds.length > 0) {
      setOutfits((current) => current.filter((outfit) => !deletedIds.includes(outfit.id)));
      setBrokenImageOutfitIds((current) =>
        Object.fromEntries(Object.entries(current).filter(([outfitId]) => !deletedIds.includes(outfitId)))
      );
    }

    setSelectedOutfitIds((current) => current.filter((outfitId) => !deletedIds.includes(outfitId)));
    if (selectedIds.length === deletedIds.length) {
      clearSelection();
    }

    setDeletingSelected(false);

    if (failures.length > 0) {
      await showDialog({
        title: '일부 코디를 삭제하지 못했어요',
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

  const confirmDeleteSelectedOutfits = async () => {
    if (selectedOutfitIds.length === 0) {
      return;
    }

    const confirmed = await showConfirmation({
      title: '선택한 코디를 삭제할까요?',
      body: `${selectedOutfitIds.length}개 코디가 목록에서 사라져요. 게시글이나 추천에 연결된 코디는 삭제할 수 없을 수 있어요.`,
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (confirmed) {
      void deleteSelectedOutfits();
    }
  };

  return (
    <View style={styles.root}>
    <ScreenScrollView
      contentContainerStyle={styles.cardScrollContent}
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadOutfits()}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
      <ScreenHeader
        title="코디"
        subtitle="저장한 스타일링을 다시 볼 수 있어요."
        eyebrow="OUTFIT"
        action={(
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="코디 추천받기"
            style={({ pressed }) => [styles.headerIconButton, getPressedStyle(pressed)]}
            onPress={() => router.push('/recommend')}
          >
            <Ionicons name="sparkles-outline" size={19} color={colors.text} />
          </Pressable>
        )}
      />

      {!isAuthenticated ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>로그인이 필요해요</Text>
          <Text style={styles.noticeText}>로그인 후 코디를 관리해요.</Text>
        </View>
      ) : null}

      <View style={styles.filterToolbar}>
        <View style={styles.filterToolbarHeader}>
          <View style={styles.filterToolbarCopy}>
            <Text style={styles.filterTitle}>코디 필터</Text>
            <Text style={styles.filterSummaryText}>
              전체 {outfits.length}개 중 {filteredOutfits.length}개
            </Text>
          </View>
        </View>
        <View style={styles.filterChipWrap}>
          {saleStatusFilterOptions.map((option) => {
            const active = activeSaleStatusFilterSet.has(option.id);

            return (
              <Pressable
                key={option.id}
                style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, getPressedStyle(pressed)]}
                onPress={() => handleToggleSaleStatusFilter(option.id)}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{option.label}</Text>
                <Text style={[styles.filterChipCount, active && styles.filterChipCountActive]}>{option.count}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {showInitialLoading ? (
        <GridSkeleton itemWidth={gridItemWidth} imageRatio={1.75} />
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {!selectionMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="코디 추천받기"
          style={({ pressed }) => [styles.recommendCta, getPressedStyle(pressed)]}
          onPress={() => router.push('/recommend')}
        >
          <View style={styles.recommendCtaIcon}>
            <Ionicons name="sparkles-outline" size={18} color="#fff" />
          </View>
          <View style={styles.recommendCtaCopy}>
            <Text style={styles.recommendCtaTitle}>오늘 입을 조합이 필요하다면</Text>
            <Text style={styles.recommendCtaText}>지금 바로 스타일링을 제안받아 보세요.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </Pressable>
      ) : null}

      {selectionMode ? (
        <View style={styles.selectionToolbar}>
          <View style={styles.selectionCopy}>
              <Text style={styles.selectionTitle}>{selectedOutfitIds.length}개 선택</Text>
            <Text style={styles.selectionSubtitle}>탭해서 선택을 조정할 수 있어요.</Text>
          </View>
          <View style={styles.selectionActions}>
            <Pressable
              style={({ pressed }) => [styles.selectionGhostButton, getPressedStyle(pressed)]}
              onPress={toggleSelectAllOutfits}
              disabled={deletingSelected || filteredOutfits.length === 0}
            >
              <Text style={styles.selectionGhostText}>{allOutfitsSelected ? '전체 해제' : '전체 선택'}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.selectionDangerButton, getPressedStyle(pressed, deletingSelected)]}
              onPress={confirmDeleteSelectedOutfits}
              disabled={deletingSelected || selectedOutfitIds.length === 0}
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

      {!showInitialLoading && filteredOutfits.length > 0 ? (
      <View style={[styles.grid, { gap: gridGap }]}>
        {filteredOutfits.map((outfit) => {
          const representativeItem = outfit.clothing_item_ids
            .map((clothingItemId) => clothingItemMap.get(clothingItemId))
            .find((item) => Boolean(item?.image_url));
          const previewImageUri = outfit.preview_media_asset_id
            ? previewImageUriByAssetId[outfit.preview_media_asset_id]
            : null;
          const representativeImageUri = representativeItem
            ? imageUriByClothingItemId[representativeItem.id] ?? resolveBackendMediaUrl(representativeItem.image_url)
            : null;
          const imageUri =
            previewImageUri ?? representativeImageUri ?? null;
          const imageSourceUri = imageUri && !brokenImageOutfitIds[outfit.id] ? imageUri : null;
          const selected = selectedOutfitIdSet.has(outfit.id);
          const saleStatus = getOutfitSaleStatus(outfit);

          return (
            <Pressable
              key={outfit.id}
              style={({ pressed }) => [
                styles.card,
                { width: gridItemWidth },
                selected && styles.cardSelected,
                getPressedStyle(pressed),
              ]}
              onPress={() =>
                selectionMode
                  ? toggleSelection(outfit.id)
                  : router.push({ pathname: '/outfits/[id]', params: { id: outfit.id } })
              }
              onLongPress={() => enterSelectionMode(outfit.id)}
              delayLongPress={260}
            >
              {imageSourceUri ? (
                <Image
                  source={{ uri: imageSourceUri }}
                  style={[styles.thumb, { height: outfitImageHeight }]}
                  resizeMode="contain"
                  onError={() => setBrokenImageOutfitIds((current) => ({ ...current, [outfit.id]: true }))}
                />
              ) : (
                <ImageFallback label="" icon="albums-outline" tone="outfit" style={[styles.thumb, styles.thumbFallback, { height: outfitImageHeight }]} />
              )}
              {selectionMode ? (
                <View style={[styles.selectionCheck, selected && styles.selectionCheckActive]}>
                  {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                </View>
              ) : null}
              {saleStatus !== 'none' ? (
                <View style={[styles.saleBadge, saleStatus === 'sold' && styles.saleBadgeSold]}>
                  <Text style={styles.saleBadgeText}>
                    {saleStatus === 'sold' ? '판매 완료 포함' : '판매 중 포함'}
                  </Text>
                </View>
              ) : null}
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>{outfit.name || '이름 없는 코디'}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      ) : null}

      {!showInitialLoading && loadedOnce && !error && filteredOutfits.length === 0 ? (
        <EmptyState
          title={outfits.length === 0 ? '저장한 코디가 없어요' : '조건에 맞는 코디가 없어요'}
          subtitle={outfits.length === 0 ? '옷장 속 옷으로 첫 조합을 만들어 보세요.' : '판매 상태 필터를 바꿔보세요.'}
          icon="albums-outline"
          actionLabel={outfits.length === 0 ? '코디 만들기' : canRevealSoldOutfits ? '판매 완료 보기' : undefined}
          onAction={outfits.length === 0 ? () => router.push('/outfit-create') : canRevealSoldOutfits ? revealSoldOutfits : undefined}
        />
      ) : null}
    </ScreenScrollView>
    <FloatingActionButton
      accessibilityLabel="코디 만들기"
      icon="add"
      onPress={() => router.push('/outfit-create')}
    />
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
  logo: { ...fontStyles.bold, fontSize: 24, color: colors.text },
  headerSubtitle: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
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
  headerButton: {
    minHeight: 42,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonText: { ...fontStyles.bold, fontSize: 13, color: '#fff' },
  secondaryHeaderButton: {
    minHeight: 42,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryHeaderButtonText: { ...fontStyles.bold, fontSize: 13, color: colors.text },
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
  recommendCta: {
    minHeight: 72,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
    marginBottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    ...shadows.soft,
  },
  recommendCtaIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendCtaCopy: {
    flex: 1,
    minWidth: 0,
  },
  recommendCtaTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  recommendCtaText: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  filterToolbar: {
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadows.soft,
  },
  filterToolbarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  filterToolbarCopy: {
    flex: 1,
    minWidth: 0,
  },
  filterTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  filterSummaryText: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  filterChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterChipActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  filterChipText: {
    ...fontStyles.bold,
    fontSize: 12,
    color: colors.text,
  },
  filterChipTextActive: {
    color: '#fff',
  },
  filterChipCount: {
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.muted,
  },
  filterChipCountActive: {
    color: 'rgba(255,255,255,0.78)',
  },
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
  saleBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    maxWidth: '82%',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  saleBadgeSold: {
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
  },
  saleBadgeText: {
    ...fontStyles.bold,
    fontSize: 10,
    lineHeight: 13,
    color: '#fff',
  },
  thumbFallbackText: {
    ...fontStyles.bold,
    fontSize: 14,
    color: colors.textSoft,
    letterSpacing: 1,
  },
  cardBody: { paddingTop: 7, gap: 3 },
  cardTitle: { ...fontStyles.bold, minHeight: 34, fontSize: 12, lineHeight: 16, color: colors.text },
});
