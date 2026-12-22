import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type LayoutChangeEvent,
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
  EmptyState,
  ErrorBanner,
  ImageFallback,
  InfoBanner,
  getPressedStyle,
} from '../src/components/ui';
import { createOutfit, getClothingItems, getMarketplaceItems } from '../src/services/api';
import {
  getClothingItemDisplayMeta,
  getClothingItemDisplayTitle,
} from '../src/services/clothing-labels';
import {
  buildClothingFilterGroups,
  buildClothingFilterOptions,
  clothingItemMatchesActiveFilters,
  clothingItemMatchesSearch,
  toggleClothingFilterSelection,
} from '../src/services/clothing-filtering';
import { getApiErrorMessage } from '../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../src/services/media-url';
import { goBackOrReplace } from '../src/navigation/back';
import type { ClothingItem } from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

export default function OutfitCreateScreen() {
  const { accessToken, isAuthenticated, user } = useSession();
  const layout = useResponsiveLayout();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [imageUriByItemId, setImageUriByItemId] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilterIds, setActiveFilterIds] = useState<string[]>([]);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [itemGridContentWidth, setItemGridContentWidth] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemGridGap = layout.gridGap;
  const itemGridWidth =
    itemGridContentWidth > 0
      ? itemGridContentWidth
      : layout.width - layout.screenPadding * 2 - layout.cardPadding * 2;
  const itemCardWidth = Math.floor((itemGridWidth - itemGridGap) / 2);

  useEffect(() => {
    if (!accessToken) {
      setItems([]);
      setImageUriByItemId({});
      setSelectedIds([]);
      return;
    }

    let cancelled = false;

    const loadItems = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await getClothingItems(accessToken, { page: 1, page_size: 100 });
        let excludedClothingItemIds: string[] = [];

        if (user?.id) {
          const [activeListingsResponse, soldListingsResponse] = await Promise.all([
            getMarketplaceItems(accessToken, {
              page: 1,
              page_size: 100,
              seller_user_id: user.id,
              status: 'active',
            }),
            getMarketplaceItems(accessToken, {
              page: 1,
              page_size: 100,
              seller_user_id: user.id,
              status: 'sold',
            }),
          ]);
          excludedClothingItemIds = Array.from(
            new Set(
              [...activeListingsResponse.items, ...soldListingsResponse.items].map((item) => item.clothing_item_id)
            )
          );
        }

        if (!cancelled) {
          const excludedClothingItemIdSet = new Set(excludedClothingItemIds);
          const availableItems = response.items.filter((item) => !excludedClothingItemIdSet.has(item.id));
          const imageUriEntries = await Promise.all(
            availableItems.map(async (item) => {
              try {
                const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
                return imageUri ? ([item.id, imageUri] as const) : null;
              } catch {
                return null;
              }
            })
          );
          setItems(availableItems);
          setImageUriByItemId(
            Object.fromEntries(
              imageUriEntries.filter((entry): entry is readonly [string, string] => entry !== null)
            )
          );
          setSelectedIds((current) => current.filter((itemId) => !excludedClothingItemIdSet.has(itemId)));
        }
      } catch (error) {
        if (!cancelled) {
          setError(getApiErrorMessage(error, '옷장을 불러오지 못했어요.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadItems();

    return () => {
      cancelled = true;
    };
  }, [accessToken, user?.id]);

  const filterOptions = useMemo(() => buildClothingFilterOptions(items), [items]);
  const filterGroups = useMemo(() => buildClothingFilterGroups(filterOptions), [filterOptions]);
  const activeFilterIdSet = useMemo(() => new Set(activeFilterIds), [activeFilterIds]);
  const activeFilterOptions = useMemo(
    () => filterOptions.filter((option) => activeFilterIdSet.has(option.id)),
    [activeFilterIdSet, filterOptions]
  );
  const filteredItems = useMemo(
    () =>
      items.filter(
        (item) =>
          clothingItemMatchesSearch(item, searchQuery) &&
          clothingItemMatchesActiveFilters(item, activeFilterIdSet, activeFilterIds.length)
      ),
    [activeFilterIdSet, activeFilterIds.length, items, searchQuery]
  );

  const handleToggle = (itemId: string) => {
    setSelectedIds((current) =>
      current.includes(itemId) ? current.filter((id) => id !== itemId) : [...current, itemId]
    );
  };

  const handleToggleFilter = (filterId: string) => {
    setActiveFilterIds((current) => toggleClothingFilterSelection(current, filterId));
  };

  const handleItemGridLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setItemGridContentWidth((current) => (Math.abs(current - nextWidth) > 1 ? nextWidth : current));
  };

  const handleOpenVirtualTryOn = () => {
    if (selectedIds.length === 0) {
      setError('가상 피팅할 옷을 선택해 주세요.');
      return;
    }

    router.push({
      pathname: '/virtual-fitting',
      params: { itemIds: selectedIds.join(',') },
    });
  };

  const handleSubmit = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (selectedIds.length === 0) {
      setError('옷을 선택해 주세요.');
      return;
    }

    setPending(true);
    setError(null);

    try {
      await createOutfit(accessToken, {
        name: name.trim() || null,
        description: description.trim() || null,
        clothing_item_ids: selectedIds,
      });

      router.replace('/outfits');
    } catch (error) {
      setError(getApiErrorMessage(error, '코디를 만들지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={styles.root}>
    <ScreenScrollView contentContainerStyle={styles.scrollContent}>
      <BackButton onPress={() => goBackOrReplace(router, '/outfits')} style={styles.backButton} />

      <View style={[styles.card, { padding: layout.cardPadding }]}>
        <Text style={styles.eyebrow}>코디</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
          코디 만들기
        </Text>

        {!isAuthenticated ? <InfoBanner title="로그인이 필요해요" body="로그인 후 코디를 만들어요." /> : null}

        <TextInput
          style={[styles.input, styles.firstInput]}
          value={name}
          onChangeText={setName}
          placeholder="코디 이름"
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={description}
          onChangeText={setDescription}
          placeholder="설명"
          placeholderTextColor={colors.muted}
          multiline
        />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>옷장 속 옷</Text>
          <View style={styles.sectionMetaRow}>
            <Text style={styles.sectionMeta}>{filteredItems.length}개 표시 / {selectedIds.length}개 선택</Text>
            {loading ? <ActivityIndicator size="small" color={colors.text} /> : null}
          </View>
        </View>

        <View style={styles.toolRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={17} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="이름이나 태그로 검색"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {searchQuery.trim().length > 0 ? (
              <Pressable
                accessibilityLabel="코디 만들기 옷 검색어 지우기"
                style={styles.searchClearButton}
                onPress={() => setSearchQuery('')}
              >
                <Ionicons name="close" size={15} color={colors.text} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.filterButton,
              activeFilterIds.length > 0 && styles.filterButtonActive,
              getPressedStyle(pressed),
            ]}
            onPress={() => setFilterSheetVisible(true)}
            disabled={filterOptions.length === 0}
          >
            <Ionicons
              name="filter-outline"
              size={16}
              color={activeFilterIds.length > 0 ? '#fff' : colors.text}
            />
            <Text style={[styles.filterButtonText, activeFilterIds.length > 0 && styles.filterButtonTextActive]}>
              필터{activeFilterIds.length > 0 ? ` ${activeFilterIds.length}` : ''}
            </Text>
          </Pressable>
        </View>

        {activeFilterOptions.length > 0 ? (
          <View style={styles.activeFilterWrap}>
            {activeFilterOptions.map((option) => (
              <Pressable
                key={option.id}
                style={({ pressed }) => [styles.activeFilterChip, getPressedStyle(pressed)]}
                onPress={() => handleToggleFilter(option.id)}
              >
                <Text style={styles.activeFilterText}>{option.label}</Text>
                <Ionicons name="close" size={13} color={colors.text} />
              </Pressable>
            ))}
            <Pressable
              style={({ pressed }) => [styles.clearFilterButton, getPressedStyle(pressed)]}
              onPress={() => setActiveFilterIds([])}
            >
              <Text style={styles.clearFilterText}>초기화</Text>
            </Pressable>
          </View>
        ) : null}

        {items.length === 0 && !loading ? (
          <EmptyState title="선택할 옷이 없어요" subtitle="코디에 넣을 옷을 옷장에 먼저 추가해 주세요." icon="shirt-outline" />
        ) : null}

        {items.length > 0 && filteredItems.length === 0 ? (
          <EmptyState title="조건에 맞는 옷이 없어요" subtitle="검색어나 필터를 줄여 다시 확인해 주세요." icon="search-outline" />
        ) : null}

        <View
          style={[styles.itemGrid, { columnGap: itemGridGap, rowGap: itemGridGap }]}
          onLayout={handleItemGridLayout}
        >
          {filteredItems.map((item) => {
            const selected = selectedIds.includes(item.id);
            const representative = selectedIds[0] === item.id;
            const imageUri = imageUriByItemId[item.id];

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [
                  styles.itemCard,
                  { width: itemCardWidth },
                  selected && styles.itemCardSelected,
                  getPressedStyle(pressed),
                ]}
                onPress={() => handleToggle(item.id)}
              >
                {imageUri ? (
                  <Image source={{ uri: imageUri }} style={styles.itemImage} />
                ) : (
                  <ImageFallback label="" icon="shirt-outline" style={[styles.itemImage, styles.imageFallback]} />
                )}
                {representative ? (
                  <View style={styles.representativeBadge}>
                    <Ionicons name="image-outline" size={11} color="#fff" />
                    <Text style={styles.representativeBadgeText}>대표 사진</Text>
                  </View>
                ) : null}
                <View style={styles.itemBody}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {getClothingItemDisplayTitle(item)}
                  </Text>
                  <Text style={styles.itemMeta} numberOfLines={2}>
                    {getClothingItemDisplayMeta(item)}
                  </Text>
                </View>
                <Ionicons
                  style={styles.itemCheckIcon}
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                  color={selected ? colors.text : colors.muted}
                />
              </Pressable>
            );
          })}
        </View>

        {error ? <ErrorBanner message={error} /> : null}

      </View>

      <Modal
        visible={filterSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterSheetVisible(false)}
      >
        <View style={styles.filterModalRoot}>
          <Pressable
            style={styles.filterModalBackdrop}
            onPress={() => setFilterSheetVisible(false)}
          />
          <View style={styles.filterSheet}>
            <View style={styles.filterHandle} />
            <View style={styles.filterSheetHeader}>
              <View>
                <Text style={styles.filterSheetTitle}>옷장 필터</Text>
                <Text style={styles.filterSheetSubtitle}>코디에 넣을 옷만 빠르게 골라요.</Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.filterResetButton, getPressedStyle(pressed)]}
                onPress={() => setActiveFilterIds([])}
              >
                <Text style={styles.filterResetText}>초기화</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.filterGroupList} showsVerticalScrollIndicator={false}>
              {filterGroups.map((group) => (
                <View key={group.label} style={styles.filterGroup}>
                  <Text style={styles.filterGroupTitle}>{group.label}</Text>
                  <View style={styles.filterChipWrap}>
                    {group.options.map((option) => {
                      const active = activeFilterIdSet.has(option.id);

                      return (
                        <Pressable
                          key={option.id}
                          style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, getPressedStyle(pressed)]}
                          onPress={() => handleToggleFilter(option.id)}
                        >
                          {option.swatch ? (
                            <View
                              style={[
                                styles.filterSwatch,
                                {
                                  backgroundColor: option.swatch,
                                  borderColor: option.swatchBorderColor ?? 'transparent',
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
              style={({ pressed }) => [styles.filterDoneButton, getPressedStyle(pressed)]}
              onPress={() => setFilterSheetVisible(false)}
            >
              <Text style={styles.filterDoneText}>적용</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScreenScrollView>
    <BottomActionBar>
      <ActionButton
        title="선택한 옷으로 가상 피팅"
        variant="ghost"
        icon="sparkles-outline"
        onPress={handleOpenVirtualTryOn}
        disabled={selectedIds.length === 0}
      />

      <ActionButton
        title="코디 만들기"
        loading={pending}
        onPress={() => void handleSubmit()}
        disabled={pending}
      />
    </BottomActionBar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { paddingBottom: 132 },
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, paddingBottom: 40 },
  backButton: {
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  eyebrow: {
    fontSize: 11,
    ...fontStyles.bold,
    letterSpacing: 1.4,
    color: colors.accent,
  },
  title: {
    marginTop: 10,
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: colors.text,
  },
  desc: {
    marginTop: 10,
    marginBottom: spacing.lg,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  firstInput: {
    marginTop: spacing.lg,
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
  multilineInput: {
    minHeight: 88,
    paddingTop: 14,
    textAlignVertical: 'top',
  },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  noteText: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginTop: 4,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionMeta: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.accent,
  },
  sectionMetaRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  searchBox: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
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
  filterButton: {
    minHeight: 44,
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
  selectedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: spacing.md,
  },
  selectedCard: {
    minHeight: 152,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    backgroundColor: colors.primarySoft,
  },
  selectedImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  selectionText: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  emptyText: {
    marginBottom: spacing.md,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  itemGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    marginBottom: spacing.md,
  },
  itemCard: {
    position: 'relative',
    minHeight: 178,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.sm,
    backgroundColor: colors.bg,
  },
  itemCardSelected: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    marginTop: spacing.sm,
  },
  itemImage: {
    width: '100%',
    aspectRatio: 1.08,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  representativeBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    minHeight: 24,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.86)',
  },
  representativeBadgeText: {
    fontSize: 10,
    ...fontStyles.bold,
    color: '#fff',
  },
  itemTitle: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  itemMeta: {
    marginTop: 3,
    fontSize: 10,
    lineHeight: 14,
    color: colors.muted,
  },
  itemCheckIcon: {
    position: 'absolute',
    top: 12,
    right: 12,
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
  },
  primaryButtonText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: '#fff',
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
    marginBottom: 10,
  },
  secondaryButtonText: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  disabledButton: {
    opacity: 0.58,
  },
  disabledButtonText: {
    color: colors.muted,
  },
  filterModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.34)',
  },
  filterModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  filterSheet: {
    maxHeight: '82%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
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
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterChipActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  filterSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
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
    color: 'rgba(255,255,255,0.72)',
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
