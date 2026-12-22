import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import {
  ActionButton,
  BackButton,
  BottomActionBar,
  ErrorBanner,
  ImageFallback,
  InfoBanner,
  ScreenHeader,
  getPressedStyle,
} from '../src/components/ui';
import {
  createOutfit,
  createVirtualTryOnPreview,
  getClothingItems,
  getMarketplaceItem,
  resolveBackendMediaUrl,
} from '../src/services/api';
import { resolveRenderableMediaUrl } from '../src/services/media-url';
import {
  buildClothingFilterGroups,
  buildClothingFilterOptions,
  clothingItemMatchesActiveFilters,
  clothingItemMatchesSearch,
  toggleClothingFilterSelection,
} from '../src/services/clothing-filtering';
import {
  getClothingItemDisplayTitle,
  getClothingCategoryLabel,
  getClothingMaterialLabel,
  getClothingSeasonLabel,
} from '../src/services/clothing-labels';
import { formatCurrencyAmount, getMarketplaceConditionLabel } from '../src/services/display-formatters';
import { getApiErrorMessage } from '../src/services/error-messages';
import { goBackOrReplace } from '../src/navigation/back';
import { setVirtualTryOnResultSnapshot } from '../src/state/generated-result-store';
import type { ClothingCategory, ClothingItem, MarketplaceItem, MediaAsset } from '../src/services/types';
import {
  buildVirtualTryOnPreviewCacheKey,
  buildVirtualTryOnPreviewRequest,
  createCachedVirtualTryOnPreview,
  getVirtualTryOnPreviewCacheEntry,
} from '../src/services/virtual-tryon-preview-cache';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

function normalizeItemIds(rawValue: string | string[] | undefined) {
  const source = Array.isArray(rawValue) ? rawValue.join(',') : rawValue ?? '';

  return Array.from(
    new Set(
      source
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    )
  );
}

function normalizeSingleParam(rawValue: string | string[] | undefined) {
  return Array.isArray(rawValue) ? rawValue[0] ?? null : rawValue ?? null;
}

const CLOSET_PAGE_SIZE = 100;

function getTryOnSlot(category: ClothingCategory) {
  return category === 'boots' ? 'shoes' : category;
}

function getTryOnSlotLabel(category: ClothingCategory) {
  return getClothingCategoryLabel(category);
}

async function getAllClothingItems(accessToken: string) {
  const firstPage = await getClothingItems(accessToken, {
    page: 1,
    page_size: CLOSET_PAGE_SIZE,
  });

  if (firstPage.pagination.total_pages <= 1) {
    return firstPage.items;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.total_pages - 1 }, (_, index) =>
      getClothingItems(accessToken, {
        page: index + 2,
        page_size: CLOSET_PAGE_SIZE,
      })
    )
  );

  return [firstPage, ...remainingPages].flatMap((response) => response.items);
}

function enforceOneItemPerTryOnSlot(itemIds: string[], items: ClothingItem[]) {
  const itemById = new Map(items.map((item) => [item.id, item]));
  const occupiedSlots = new Set<string>();
  const nextIds: string[] = [];

  itemIds.forEach((itemId) => {
    const item = itemById.get(itemId);
    if (!item) {
      nextIds.push(itemId);
      return;
    }

    const slot = getTryOnSlot(item.category);
    if (occupiedSlots.has(slot)) {
      return;
    }

    occupiedSlots.add(slot);
    nextIds.push(itemId);
  });

  return nextIds;
}

export default function VirtualFittingScreen() {
  const layout = useResponsiveLayout();
  const { itemIds, sourceOutfitId, marketplaceItemId, previewCacheKey } = useLocalSearchParams<{
    itemIds?: string | string[];
    sourceOutfitId?: string | string[];
    marketplaceItemId?: string | string[];
    previewCacheKey?: string | string[];
  }>();
  const { accessToken, isAuthenticated, user } = useSession();
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [marketplaceItem, setMarketplaceItem] = useState<MarketplaceItem | null>(null);
  const [marketplaceImageUri, setMarketplaceImageUri] = useState<string | null>(null);
  const [loadingMarketplaceItem, setLoadingMarketplaceItem] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>(() => normalizeItemIds(itemIds));
  const [loadingItems, setLoadingItems] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [savedOutfitId, setSavedOutfitId] = useState<string | null>(null);
  const [outfitName, setOutfitName] = useState('가???�팅 코디');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilterIds, setActiveFilterIds] = useState<string[]>([]);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const normalizedSourceOutfitId = useMemo(() => normalizeSingleParam(sourceOutfitId), [sourceOutfitId]);
  const normalizedMarketplaceItemId = useMemo(() => normalizeSingleParam(marketplaceItemId), [marketplaceItemId]);
  const normalizedPreviewCacheKey = useMemo(() => normalizeSingleParam(previewCacheKey), [previewCacheKey]);

  useEffect(() => {
    setSelectedItemIds((current) => {
      if (current.length > 0) {
        return current;
      }

      return normalizeItemIds(itemIds);
    });
  }, [itemIds]);

  useEffect(() => {
    if (!accessToken) {
      setItems([]);
      setPreviewAsset(null);
      setError(null);
      return;
    }

    let cancelled = false;

    const loadItems = async () => {
      setLoadingItems(true);
      setError(null);

      try {
        const clothingItems = await getAllClothingItems(accessToken);

        if (!cancelled) {
          setItems(clothingItems);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(getApiErrorMessage(error, '?�장??불러?��? 못했?�요.'));
      } finally {
        if (!cancelled) {
          setLoadingItems(false);
        }
      }
    };

    void loadItems();

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !normalizedMarketplaceItemId) {
      setMarketplaceItem(null);
      setMarketplaceImageUri(null);
      setLoadingMarketplaceItem(false);
      return;
    }

    let cancelled = false;

    const loadMarketplaceItem = async () => {
      setLoadingMarketplaceItem(true);
      setError(null);

      try {
        const response = await getMarketplaceItem(accessToken, normalizedMarketplaceItemId);
        const imageUri = await resolveRenderableMediaUrl(accessToken, response.data.image_url);

        if (!cancelled) {
          setMarketplaceItem(response.data);
          setMarketplaceImageUri(imageUri);
        }
      } catch (error) {
        if (!cancelled) {
          setMarketplaceItem(null);
          setMarketplaceImageUri(null);
          setError(getApiErrorMessage(error, '마켓 ?�품??불러?��? 못했?�요.'));
        }
      } finally {
        if (!cancelled) {
          setLoadingMarketplaceItem(false);
        }
      }
    };

    void loadMarketplaceItem();

    return () => {
      cancelled = true;
    };
  }, [accessToken, normalizedMarketplaceItemId]);

  useEffect(() => {
    if (items.length === 0 || selectedItemIds.length <= 1) {
      return;
    }

    const nextSelectedItemIds = enforceOneItemPerTryOnSlot(selectedItemIds, items);
    if (nextSelectedItemIds.length !== selectedItemIds.length) {
      setSelectedItemIds(nextSelectedItemIds);
      setPreviewAsset(null);
      setSavedOutfitId(null);
      setSuccessMessage(null);
    }
  }, [items, selectedItemIds]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedItemIds.includes(item.id)),
    [items, selectedItemIds]
  );
  const filterOptions = useMemo(() => buildClothingFilterOptions(items), [items]);
  const filterGroups = useMemo(() => buildClothingFilterGroups(filterOptions), [filterOptions]);
  const activeFilterIdSet = useMemo(() => new Set(activeFilterIds), [activeFilterIds]);
  const availableFilterIds = useMemo(
    () => new Set(filterOptions.map((option) => option.id)),
    [filterOptions]
  );
  const activeFilterOptions = useMemo(
    () => filterOptions.filter((option) => activeFilterIdSet.has(option.id)),
    [activeFilterIdSet, filterOptions]
  );
  const filteredItems = useMemo(
    () =>
      items.filter(
        (item) =>
          clothingItemMatchesActiveFilters(item, activeFilterIdSet, activeFilterIds.length) &&
          clothingItemMatchesSearch(item, searchQuery)
      ),
    [activeFilterIdSet, activeFilterIds.length, items, searchQuery]
  );
  const selectedSlotByItemId = useMemo(() => {
    const nextSlotByItemId = new Map<string, string>();
    items.forEach((item) => {
      if (selectedItemIds.includes(item.id)) {
        nextSlotByItemId.set(item.id, getTryOnSlot(item.category));
      }
    });

    return nextSlotByItemId;
  }, [items, selectedItemIds]);
  const marketplaceTryOnSlot = useMemo(
    () => (marketplaceItem?.category ? getTryOnSlot(marketplaceItem.category) : null),
    [marketplaceItem?.category]
  );
  const selectedSlots = useMemo(
    () => {
      const nextSlots = new Set(selectedSlotByItemId.values());
      if (marketplaceTryOnSlot) {
        nextSlots.add(marketplaceTryOnSlot);
      }
      return nextSlots;
    },
    [marketplaceTryOnSlot, selectedSlotByItemId]
  );
  const requestItemIds = useMemo(
    () => enforceOneItemPerTryOnSlot(selectedItemIds, items),
    [items, selectedItemIds]
  );
  const currentPreviewCacheKey = useMemo(
    () =>
      buildVirtualTryOnPreviewCacheKey({
        userId: user?.id,
        clothingItemIds: requestItemIds,
        marketplaceItemId: normalizedMarketplaceItemId,
        sourceOutfitId: normalizedSourceOutfitId,
      }),
    [normalizedMarketplaceItemId, normalizedSourceOutfitId, requestItemIds, user?.id]
  );
  const totalSelectedCount = requestItemIds.length + (normalizedMarketplaceItemId ? 1 : 0);
  const canGeneratePreview = isAuthenticated && totalSelectedCount > 0 && !submitting && !loadingMarketplaceItem;

  useEffect(() => {
    const cacheKey = currentPreviewCacheKey ?? normalizedPreviewCacheKey;
    const cachedPreview = getVirtualTryOnPreviewCacheEntry(cacheKey);

    if (!cacheKey || !cachedPreview) {
      return;
    }

    let cancelled = false;

    if (cachedPreview.status === 'ready' && cachedPreview.mediaAsset) {
      setPreviewAsset(cachedPreview.mediaAsset);
      setSavedOutfitId(null);
      setSuccessMessage('준비된 ?�팅 미리보기�?불러?�어??');
      return;
    }

    if (cachedPreview.status === 'pending' && cachedPreview.promise) {
      setSubmitting(true);
      setError(null);
      setSavedOutfitId(null);
      setSuccessMessage(null);

      cachedPreview.promise
        .then((mediaAsset) => {
          if (!cancelled) {
            setPreviewAsset(mediaAsset);
            setSuccessMessage('?�팅 미리보기가 준비됐?�요.');
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) {
            setSubmitting(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [currentPreviewCacheKey, normalizedPreviewCacheKey]);

  useEffect(() => {
    if (!marketplaceTryOnSlot || items.length === 0 || selectedItemIds.length === 0) {
      return;
    }

    const nextSelectedItemIds = selectedItemIds.filter((itemId) => {
      const item = items.find((currentItem) => currentItem.id === itemId);
      return !item || getTryOnSlot(item.category) !== marketplaceTryOnSlot;
    });

    if (nextSelectedItemIds.length !== selectedItemIds.length) {
      setSelectedItemIds(nextSelectedItemIds);
      setPreviewAsset(null);
      setSavedOutfitId(null);
      setSuccessMessage(null);
    }
  }, [items, marketplaceTryOnSlot, selectedItemIds]);

  const handleToggleItem = (itemId: string) => {
    setError(null);
    setPreviewAsset(null);
    setSavedOutfitId(null);
    setSuccessMessage(null);

    setSelectedItemIds((current) => {
      if (current.includes(itemId)) {
        return current.filter((id) => id !== itemId);
      }

      const nextItem = items.find((item) => item.id === itemId);
      if (!nextItem) {
        return [...current, itemId];
      }

      const nextSlot = getTryOnSlot(nextItem.category);
      if (marketplaceTryOnSlot && nextSlot === marketplaceTryOnSlot) {
        setError('마켓 ?�품�?같�? 부?�의 ?��? ?�께 ?�택?????�어??');
        return current;
      }

      return [
        ...current.filter((id) => {
          const currentItem = items.find((item) => item.id === id);
          return !currentItem || getTryOnSlot(currentItem.category) !== nextSlot;
        }),
        itemId,
      ];
    });
  };
  const handleToggleFilter = (filterId: string) => {
    setActiveFilterIds((current) => toggleClothingFilterSelection(current, filterId));
  };

  useEffect(() => {
    setActiveFilterIds((current) => current.filter((filterId) => availableFilterIds.has(filterId)));
  }, [availableFilterIds]);

  const handleGeneratePreview = async () => {
    if (!accessToken) {
      setError('로그?�이 ?�요?�요.');
      return;
    }

    if (totalSelectedCount === 0) {
      setError('?�이??마켓 ?�품???�택??주세??');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSavedOutfitId(null);
    setSuccessMessage(null);

    try {
      const cacheInput = {
        userId: user?.id,
        clothingItemIds: requestItemIds,
        marketplaceItemId: normalizedMarketplaceItemId,
        sourceOutfitId: normalizedSourceOutfitId,
      };
      const cacheKey = buildVirtualTryOnPreviewCacheKey(cacheInput);
      const previewRequest = buildVirtualTryOnPreviewRequest(cacheInput);

      if (!cacheKey || !previewRequest) {
        setError('?�이??마켓 ?�품???�택??주세??');
        return;
      }

      const mediaAsset = await createCachedVirtualTryOnPreview(cacheKey, async () => {
        const response = await createVirtualTryOnPreview(accessToken, previewRequest);
        return response.data;
      });

      setPreviewAsset(null);
      setVirtualTryOnResultSnapshot({
        previewAsset: mediaAsset,
        clothingItemIds: requestItemIds,
        sourceOutfitId: normalizedSourceOutfitId,
        marketplaceItemId: normalizedMarketplaceItemId,
      });
      router.replace('/virtual-fitting-result');
    } catch (error) {
      setError(getApiErrorMessage(error, '미리보기�?만들지 못했?�요.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveOutfit = async () => {
    if (!accessToken) {
      setError('로그?�이 ?�요?�요.');
      return;
    }

    if (!previewAsset) {
      setError('미리보기�?먼�? 만들??주세??');
      return;
    }

    setSavingOutfit(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const normalizedOutfitName = outfitName.trim() || '가???�팅 코디';
      const response = await createOutfit(accessToken, {
        name: normalizedOutfitName,
        description: '가???�팅?�서 ?�?�한 코디?�요.',
        clothing_item_ids: requestItemIds,
        preview_media_asset_id: previewAsset.id,
      });

      setSavedOutfitId(response.data.id);
      setSuccessMessage('코디???�?�했?�요.');
    } catch (error) {
      setError(getApiErrorMessage(error, '코디가 ?�?�되지 ?�았?�요.'));
    } finally {
      setSavingOutfit(false);
    }
  };

  const handleSharePreview = () => {
    if (!previewAsset) {
      setError('미리보기�?먼�? 만들??주세??');
      return;
    }

    router.push({
      pathname: '/post-create',
      params: {
        itemIds: requestItemIds.join(','),
        mediaAssetId: previewAsset.id,
      },
    });
  };

  return (
    <>
      <ScreenScrollView contentContainerStyle={styles.screenContent}>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/outfits')} />

        <ScreenHeader title="Virtual fitting" subtitle="Preview selected items before saving an outfit." eyebrow="Virtual Try-On" />

      {!isAuthenticated ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Login required</Text>
          <Text style={styles.noticeText}>Log in to create a virtual fitting preview.</Text>
        </View>
      ) : null}

      {normalizedMarketplaceItemId ? (
        <View style={styles.marketplaceSourceCard}>
          <View style={styles.marketplaceImageWrap}>
            {marketplaceImageUri ? (
              <Image
                source={{ uri: marketplaceImageUri }}
                style={styles.marketplaceImage}
                resizeMode="cover"
              />
            ) : (
              <ImageFallback
                label={loadingMarketplaceItem ? 'Loading' : ''}
                tone="market"
                style={styles.marketplaceImageFallback}
              />
            )}
          </View>
          <View style={styles.marketplaceSourceBody}>
            <Text style={styles.marketplaceSourceLabel}>Marketplace item</Text>
            <Text style={styles.marketplaceSourceTitle} numberOfLines={2}>
              {marketplaceItem?.title ?? 'Loading product'}
            </Text>
            {marketplaceItem ? (
              <View style={styles.marketplaceSourceMetaRow}>
                <Text style={styles.marketplaceSourcePrice}>
                  {formatCurrencyAmount(marketplaceItem.price, marketplaceItem.currency)}
                </Text>
                <Text style={styles.marketplaceSourceDivider}>·</Text>
                <Text style={styles.marketplaceSourceMeta}>
                  {getMarketplaceConditionLabel(marketplaceItem.condition)}
                </Text>
                {marketplaceItem.category ? (
                  <>
                    <Text style={styles.marketplaceSourceDivider}>·</Text>
                    <Text style={styles.marketplaceSourceMeta}>
                      {getClothingCategoryLabel(marketplaceItem.category)}
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}
            <Text style={styles.marketplaceSourceText}>Combine this marketplace item with closet items for fitting.</Text>


          </View>
        </View>
      ) : null}

      {normalizedSourceOutfitId ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Source outfit</Text>
          <Text style={styles.noticeText}>{normalizedSourceOutfitId}</Text>
        </View>
      ) : null}

      <View style={[styles.sectionCard, { padding: layout.isCompact ? spacing.lg : spacing.xl }]}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Selected items</Text>
            <Text style={styles.sectionMeta}>{totalSelectedCount} selected</Text>
        </View>
        {normalizedMarketplaceItemId || selectedItems.length > 0 ? (
          <View style={styles.selectionList}>
            {normalizedMarketplaceItemId ? (
              <View style={[styles.selectionChip, styles.marketplaceSelectionChip]}>
                <Ionicons name="bag-handle-outline" size={13} color={colors.text} />
                <Text style={styles.selectionChipText} numberOfLines={1}>
                  {marketplaceItem?.title ?? '마켓 ?�품'}
                </Text>
                {marketplaceItem?.category ? (
                  <Text style={styles.selectionChipMeta}>
                    {getClothingCategoryLabel(marketplaceItem.category)}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {selectedItems.map((item) => (
              <View key={item.id} style={styles.selectionChip}>
                <Text style={styles.selectionChipText}>{getClothingItemDisplayTitle(item)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>Select at least one closet or marketplace item.</Text>
        )}
        {normalizedMarketplaceItemId ? (
          <Text style={styles.selectionBridgeText}>
            Add closet items to this marketplace fitting.
          </Text>
        ) : null}
      </View>

      <View style={[styles.sectionCard, { padding: layout.isCompact ? spacing.lg : spacing.xl }]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Closet items</Text>
          <Text style={styles.sectionMeta}>One item per slot</Text>
        </View>
        <Text style={styles.sectionHint}>
          {marketplaceTryOnSlot
            ? 'Items in the same slot as the marketplace item cannot be selected.'
            : 'Selecting an item in the same slot replaces the previous selection.'}
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by name or tag"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {searchQuery.trim().length > 0 ? (
            <Pressable
              accessibilityLabel="Clear virtual fitting search"
              style={styles.searchClearButton}
              onPress={() => setSearchQuery('')}
            >
              <Ionicons name="close" size={15} color={colors.text} />
            </Pressable>
          ) : null}
          <Pressable
            style={[styles.filterButton, activeFilterIds.length > 0 && styles.filterButtonActive]}
            onPress={() => setFilterSheetVisible(true)}
            disabled={filterOptions.length === 0}
          >
            <Ionicons
              name="filter-outline"
              size={15}
              color={activeFilterIds.length > 0 ? '#fff' : colors.text}
            />
            <Text style={[styles.filterButtonText, activeFilterIds.length > 0 && styles.filterButtonTextActive]}>
              {'Filter' + (activeFilterIds.length > 0 ? ' ' + activeFilterIds.length : '')}
            </Text>
          </Pressable>
        </View>

        {activeFilterOptions.length > 0 ? (
          <View style={styles.activeFilterWrap}>
            {activeFilterOptions.map((option) => (
              <Pressable
                key={option.id}
                style={styles.activeFilterChip}
                onPress={() => handleToggleFilter(option.id)}
              >
                <Text style={styles.activeFilterText}>{option.label}</Text>
                <Ionicons name="close" size={13} color={colors.text} />
              </Pressable>
            ))}
            <Pressable style={styles.clearFilterButton} onPress={() => setActiveFilterIds([])}>
              <Text style={styles.clearFilterText}>Reset</Text>
            </Pressable>
          </View>
        ) : null}

        {loadingItems ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.loadingText}>Loading items</Text>
          </View>
        ) : null}

        {!loadingItems && items.length === 0 ? (
          <Text style={styles.emptyText}>No usable items are available.</Text>
        ) : null}

        {!loadingItems && items.length > 0 && filteredItems.length === 0 ? (
          <Text style={styles.emptyText}>No items match the current filters.</Text>
        ) : null}

        <View style={styles.itemList}>
          {filteredItems.map((item) => {
            const selected = selectedItemIds.includes(item.id);
            const itemSlot = getTryOnSlot(item.category);
            const blockedByMarketplaceSlot = !selected && marketplaceTryOnSlot === itemSlot;
            const sameSlotSelectedByAnotherItem = !selected && selectedSlots.has(itemSlot);
            const disabled = blockedByMarketplaceSlot;

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [
                  styles.itemCard,
                  selected && styles.itemCardSelected,
                  disabled && styles.itemCardDisabled,
                  getPressedStyle(pressed, disabled),
                ]}
                onPress={() => handleToggleItem(item.id)}
                disabled={disabled}
              >
                {item.image_url ? (
                  <Image
                    source={{ uri: resolveBackendMediaUrl(item.image_url) }}
                    style={styles.itemImage}
                    resizeMode="cover"
                  />
                ) : (
                  <ImageFallback label="" style={[styles.itemImage, styles.itemImageFallback]} />
                )}

                <View style={styles.itemBody}>
                  <Text style={styles.itemTitle}>{getClothingItemDisplayTitle(item)}</Text>
                  <Text style={styles.itemSlot}>{getTryOnSlotLabel(item.category)}</Text>
                  {blockedByMarketplaceSlot ? (
                    <Text style={styles.itemSlotWarning}>Same slot as the marketplace item.</Text>
                  ) : sameSlotSelectedByAnotherItem ? (
                    <Text style={styles.itemSlotWarning}>This will replace the selected item in the same slot.</Text>
                  ) : null}
                  <Text style={styles.itemMeta}>
                    Season: {getClothingSeasonLabel(item.season) || 'None'}
                  </Text>
                  <Text style={styles.itemMeta}>
                    Material: {getClothingMaterialLabel(item.material) || 'None'}
                  </Text>
                </View>

                <View style={[styles.selectDot, selected && styles.selectDotActive, disabled && styles.selectDotDisabled]}>
                  {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? <ErrorBanner message={error} /> : null}
      {successMessage ? <InfoBanner title="Done" body={successMessage} /> : null}

      {previewAsset ? (
        <View style={styles.previewCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>미리보기</Text>
          </View>

          <Image
            source={{ uri: resolveBackendMediaUrl(previewAsset.storage_url) }}
            style={styles.previewImage}
            resizeMode="contain"
          />

          <View style={styles.outfitNameField}>
            <Text style={styles.outfitNameLabel}>Outfit name</Text>
            <TextInput
              style={styles.outfitNameInput}
              value={outfitName}
              onChangeText={setOutfitName}
              placeholder="Outfit name"
              placeholderTextColor={colors.muted}
              maxLength={40}
              returnKeyType="done"
            />
          </View>

          <ActionButton
            title={savingOutfit ? 'Saving' : 'Save to outfits'}
            icon="bookmark-outline"
            loading={savingOutfit}
            onPress={() => void handleSaveOutfit()}
            disabled={savingOutfit}
            style={styles.saveButton}
          />

          <Pressable
            style={({ pressed }) => [styles.secondaryActionButton, getPressedStyle(pressed)]}
            onPress={handleSharePreview}
          >
            <Ionicons name="share-social-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryActionButtonText}>Share as post</Text>
          </Pressable>

          {savedOutfitId ? (
            <Pressable
              style={({ pressed }) => [styles.secondaryActionButton, getPressedStyle(pressed)]}
              onPress={() => router.push({ pathname: '/outfits/[id]', params: { id: savedOutfitId } })}
            >
              <Ionicons name="albums-outline" size={18} color={colors.text} />
              <Text style={styles.secondaryActionButtonText}>View saved outfit</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      </ScreenScrollView>
      <BottomActionBar>
        <View style={styles.bottomActionContent}>
          <View style={styles.bottomActionCopy}>
            <Text style={styles.bottomActionTitle}>Virtual fitting preview</Text>
            <Text style={styles.bottomActionSubtitle}>
              {totalSelectedCount > 0 ? `${totalSelectedCount} selected` : 'Select closet or marketplace items.'}
            </Text>
          </View>
          <ActionButton
            title={submitting ? 'Creating' : 'Create preview'}
            icon="sparkles-outline"
            loading={submitting}
            onPress={() => void handleGeneratePreview()}
            disabled={!canGeneratePreview}
            style={styles.stickyGenerateButton}
          />
        </View>
      </BottomActionBar>
      <Modal
        transparent
        visible={filterSheetVisible}
        animationType="slide"
        onRequestClose={() => setFilterSheetVisible(false)}
      >
        <View style={styles.filterModalRoot}>
          <Pressable style={styles.filterModalBackdrop} onPress={() => setFilterSheetVisible(false)} />
          <View style={styles.filterSheet}>
            <View style={styles.filterHandle} />
            <View style={styles.filterSheetHeader}>
              <View>
                <Text style={styles.filterSheetTitle}>Closet filters</Text>
                <Text style={styles.filterSheetSubtitle}>Show only items usable for fitting.</Text>
              </View>
              <Pressable
                style={styles.filterResetButton}
                onPress={() => setActiveFilterIds([])}
                disabled={activeFilterIds.length === 0}
              >
                <Text style={styles.filterResetText}>Reset</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.filterGroupList}>
              {filterGroups.map((group) => (
                <View key={group.label} style={styles.filterGroup}>
                  <Text style={styles.filterGroupTitle}>{group.label}</Text>
                  <View style={styles.filterChipWrap}>
                    {group.options.map((option) => {
                      const active = activeFilterIdSet.has(option.id);

                      return (
                        <Pressable
                          key={option.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => handleToggleFilter(option.id)}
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

            <Pressable style={styles.filterDoneButton} onPress={() => setFilterSheetVisible(false)}>
              <Text style={styles.filterDoneText}>Apply</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  backButton: {
  },
  screenContent: {
    paddingBottom: 132,
  },
  headerTitle: {
    fontSize: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  headerGhost: {
    width: 42,
    height: 42,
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
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: colors.text,
  },
  heroDesc: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  inlineCode: {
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
  marketplaceSourceCard: {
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
  marketplaceImageWrap: {
    width: 78,
    height: 78,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSoft,
  },
  marketplaceImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceSoft,
  },
  marketplaceImageFallback: {
    width: '100%',
    height: '100%',
  },
  marketplaceSourceBody: {
    flex: 1,
    minWidth: 0,
  },
  marketplaceSourceLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.accent,
  },
  marketplaceSourceTitle: {
    marginTop: 4,
    fontSize: 15,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  marketplaceSourceText: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  marketplaceSourceMetaRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  marketplaceSourcePrice: {
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  marketplaceSourceDivider: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedSoft,
  },
  marketplaceSourceMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.soft,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionMeta: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.accent,
  },
  sectionHint: {
    marginTop: -4,
    marginBottom: spacing.md,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  searchBox: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    paddingLeft: spacing.md,
    paddingRight: 6,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.text,
  },
  searchClearButton: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButton: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  filterButtonActive: {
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
    gap: 7,
    marginBottom: spacing.md,
  },
  activeFilterChip: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
  },
  activeFilterText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  clearFilterButton: {
    minHeight: 30,
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
  },
  clearFilterText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.muted,
  },
  selectionList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectionChip: {
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  marketplaceSelectionChip: {
    backgroundColor: colors.accentSoft,
  },
  selectionChipText: {
    flexShrink: 1,
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  selectionChipMeta: {
    fontSize: 11,
    color: colors.muted,
  },
  selectionBridgeText: {
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: spacing.md,
  },
  loadingText: {
    fontSize: 13,
    color: colors.muted,
  },
  itemList: {
    gap: 12,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
  },
  itemCardSelected: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  itemCardDisabled: {
    opacity: 0.56,
    backgroundColor: colors.surfaceSoft,
  },
  itemImage: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  itemImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    gap: 4,
  },
  itemTitle: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  itemSlot: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.text,
  },
  itemSlotWarning: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.accent,
  },
  itemMeta: {
    fontSize: 12,
    color: colors.muted,
  },
  selectDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  selectDotActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  selectDotDisabled: {
    backgroundColor: colors.line,
    borderColor: colors.line,
  },
  errorText: {
    marginBottom: spacing.md,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
  successText: {
    marginBottom: spacing.md,
    fontSize: 12,
    lineHeight: 18,
    color: colors.success,
  },
  bottomActionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bottomActionCopy: {
    flex: 1,
    minWidth: 0,
  },
  bottomActionTitle: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  bottomActionSubtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
  },
  stickyGenerateButton: {
    width: 150,
    minHeight: 48,
    marginTop: 0,
  },
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  previewImage: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.line,
  },
  outfitNameField: {
    gap: 8,
    marginTop: spacing.md,
  },
  outfitNameLabel: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  outfitNameInput: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    color: colors.text,
  },
  saveButton: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.md,
  },
  secondaryActionButton: {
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
  secondaryActionButtonText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  filterModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(17,24,39,0.36)',
  },
  filterSheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  filterHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
    marginBottom: spacing.lg,
  },
  filterSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  filterSheetTitle: {
    fontSize: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterSheetSubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: colors.muted,
  },
  filterResetButton: {
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
  },
  filterResetText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterGroupList: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  filterGroup: {
    gap: spacing.sm,
  },
  filterGroupTitle: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  filterChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  filterChipActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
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
    color: colors.muted,
  },
  filterChipCountActive: {
    color: 'rgba(255,255,255,0.76)',
  },
  filterSwatch: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 1,
  },
  filterSwatchActive: {
    borderColor: 'rgba(255,255,255,0.86)',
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