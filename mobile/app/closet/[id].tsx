import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ClothingColorPicker } from '../../src/components/clothing-color-picker';
import {
  ClothingMaterialPicker,
  ClothingPatternPicker,
  ClothingStyleTagPicker,
} from '../../src/components/clothing-metadata-picker';
import { ScreenScrollView } from '../../src/components/screen';
import { ActionButton, BackButton } from '../../src/components/ui';
import {
  ApiError,
  deleteClothingItem,
  getClothingItem,
  getMarketplaceItems,
  getOutfits,
  getPosts,
  updateClothingItem,
} from '../../src/services/api';
import { getClothingCategoryLabel, isDisplayedAsShoesCategory } from '../../src/services/clothing-labels';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../../src/services/media-url';
import { goBackOrReplace } from '../../src/navigation/back';
import {
  isAllSeasonSelected,
  SEASON_CHOICES,
  SeasonChoice,
  seasonChoicesToCanonicalSeason,
  seasonToChoices,
  toggleAllSeasonChoice,
  toggleSeasonChoice,
} from '../../src/services/season-selection';
import type {
  ClothingCategory,
  ClothingItem,
  MarketplaceItem,
  MarketplaceStatus,
  Outfit,
  Post,
  Season,
} from '../../src/services/types';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

const CATEGORY_OPTIONS: ClothingCategory[] = ['top', 'bottom', 'outerwear', 'dress', 'shoes', 'bag', 'accessory'];
const CLOSET_MARKETPLACE_STATUSES: MarketplaceStatus[] = ['draft', 'active', 'reserved', 'sold'];

type ConnectedLocations = {
  outfits: Outfit[];
  posts: Post[];
  marketplaceItems: MarketplaceItem[];
};

function getCategoryLabel(category: ClothingCategory) {
  return getClothingCategoryLabel(category);
}

function isCategoryOptionActive(currentCategory: ClothingCategory, option: ClothingCategory) {
  return currentCategory === option || (option === 'shoes' && isDisplayedAsShoesCategory(currentCategory));
}

function getSeasonLabel(season: Season) {
  switch (season) {
    case 'all_season':
      return '사계절';
    case 'spring':
      return '봄';
    case 'summer':
      return '여름';
    case 'fall':
      return '가을';
    case 'winter':
      return '겨울';
  }
}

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

function formatReferenceNames(names: string[]) {
  if (names.length === 0) {
    return '';
  }

  const visibleNames = names.slice(0, 3).join(', ');
  return names.length > 3 ? `${visibleNames} 외 ${names.length - 3}개` : visibleNames;
}

function getOutfitName(outfit: Outfit) {
  return outfit.name?.trim() || '이름 없는 코디';
}

function getPostName(post: Post) {
  return post.content.trim().slice(0, 24) || '내용 없는 게시글';
}

function getMarketplaceName(item: MarketplaceItem) {
  return `${item.title} (${getMarketplaceStatusLabel(item.status)})`;
}

function emptyConnectedLocations(): ConnectedLocations {
  return {
    outfits: [],
    posts: [],
    marketplaceItems: [],
  };
}

function mapItemToForm(item: ClothingItem) {
  return {
    title: item.title ?? '',
    category: item.category,
    color: item.color,
    material: item.material ?? '',
    pattern: item.pattern ?? '',
    seasonChoices: seasonToChoices(item.season),
    styleTags: item.style_tags,
    brand: item.brand ?? '',
  };
}

function formatDetailDate(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function shouldShowUpdatedAt(item: ClothingItem) {
  return new Date(item.updated_at).getTime() !== new Date(item.created_at).getTime();
}

function ConnectedLocationRow({
  icon,
  label,
  count,
  detail,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  count: number;
  detail: string;
}) {
  if (count === 0) {
    return null;
  }

  return (
    <View style={styles.connectedRow}>
      <View style={styles.connectedIconWrap}>
        <Ionicons name={icon} size={16} color={colors.text} />
      </View>
      <View style={styles.connectedRowCopy}>
        <Text style={styles.connectedRowTitle}>{label}</Text>
        <Text style={styles.connectedRowDetail} numberOfLines={1}>{detail}</Text>
      </View>
      <Text style={styles.connectedRowCount}>{count}</Text>
    </View>
  );
}

export default function ClosetDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const itemId = Array.isArray(id) ? id[0] : id;
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation } = useConfirmationDialog();
  const layout = useResponsiveLayout();

  const [item, setItem] = useState<ClothingItem | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [marketplaceStatus, setMarketplaceStatus] = useState<MarketplaceStatus | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [category, setCategory] = useState<ClothingCategory>('top');
  const [seasonChoices, setSeasonChoices] = useState<SeasonChoice[]>([]);
  const [color, setColor] = useState('');
  const [material, setMaterial] = useState('');
  const [pattern, setPattern] = useState('');
  const [styleTags, setStyleTags] = useState<string[]>([]);
  const [brand, setBrand] = useState('');
  const [connectedLocations, setConnectedLocations] = useState<ConnectedLocations>(emptyConnectedLocations);
  const [connectedLocationsLoading, setConnectedLocationsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !itemId) {
      setItem(null);
      setImageUri(null);
      setMarketplaceStatus(null);
      setConnectedLocations(emptyConnectedLocations());
      return;
    }

    let cancelled = false;

    const loadItem = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await getClothingItem(accessToken, itemId);
        const nextImageUri = await resolveRenderableMediaUrl(accessToken, response.data.image_url);
        let nextConnectedLocations = emptyConnectedLocations();

        if (user?.id) {
          nextConnectedLocations = await loadConnectedLocations(accessToken, response.data.id, user.id);
        }

        if (cancelled) {
          return;
        }

        setItem(response.data);
        setImageUri(nextImageUri);
        setConnectedLocations(nextConnectedLocations);
        setMarketplaceStatus(nextConnectedLocations.marketplaceItems[0]?.status ?? null);
        const form = mapItemToForm(response.data);
        setItemTitle(form.title);
        setCategory(form.category);
        setSeasonChoices(form.seasonChoices);
        setColor(form.color);
        setMaterial(form.material);
        setPattern(form.pattern);
        setStyleTags(form.styleTags);
        setBrand(form.brand);
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(getApiErrorMessage(error, '옷 정보를 불러오지 못했어요.'));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadItem();

    return () => {
      cancelled = true;
    };
  }, [accessToken, itemId, user?.id]);

  const loadConnectedLocations = async (
    nextAccessToken: string,
    clothingItemId: string,
    userId: string
  ): Promise<ConnectedLocations> => {
    setConnectedLocationsLoading(true);

    try {
      const [outfitsResult, postsResult, marketplaceResult] = await Promise.allSettled([
        getOutfits(nextAccessToken, { page: 1, page_size: 100 }),
        getPosts(nextAccessToken, {
          page: 1,
          page_size: 100,
          author_user_id: userId,
        }),
        Promise.all(
          CLOSET_MARKETPLACE_STATUSES.map((status) =>
            getMarketplaceItems(nextAccessToken, {
              page: 1,
              page_size: 100,
              seller_user_id: userId,
              status,
            })
          )
        ),
      ]);

      return {
        outfits:
          outfitsResult.status === 'fulfilled'
            ? outfitsResult.value.items.filter((outfit) => outfit.clothing_item_ids.includes(clothingItemId))
            : [],
        posts:
          postsResult.status === 'fulfilled'
            ? postsResult.value.items
                .filter((post) => post.status !== 'deleted')
                .filter((post) => post.clothing_item_ids?.includes(clothingItemId))
            : [],
        marketplaceItems:
          marketplaceResult.status === 'fulfilled'
            ? marketplaceResult.value
                .flatMap((response) => response.items)
                .filter((listing) => listing.clothing_item_id === clothingItemId && listing.status !== 'removed')
            : [],
      };
    } finally {
      setConnectedLocationsLoading(false);
    }
  };

  const connectedLocationCount =
    connectedLocations.outfits.length +
    connectedLocations.posts.length +
    connectedLocations.marketplaceItems.length;

  const hasUnsavedChanges = useMemo(() => {
    if (!item) {
      return false;
    }

    const original = mapItemToForm(item);

    return (
      itemTitle !== original.title ||
      category !== original.category ||
      seasonChoicesToCanonicalSeason(seasonChoices) !== seasonChoicesToCanonicalSeason(original.seasonChoices) ||
      color !== original.color ||
      material !== original.material ||
      pattern !== original.pattern ||
      brand !== original.brand ||
      styleTags.join('\u0000') !== original.styleTags.join('\u0000')
    );
  }, [brand, category, color, item, itemTitle, material, pattern, seasonChoices, styleTags]);

  useEffect(() => {
    if (hasUnsavedChanges) {
      setSaveSuccess(false);
    }
  }, [hasUnsavedChanges]);

  const handleSave = async () => {
    if (!accessToken || !itemId) {
      setError('로그인이 필요해요.');
      return;
    }

    if (!color) {
      setError('색상을 선택해 주세요.');
      return;
    }

    if (!hasUnsavedChanges) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const response = await updateClothingItem(accessToken, itemId, {
        title: itemTitle.trim() || null,
        category,
        season: seasonChoicesToCanonicalSeason(seasonChoices) ?? 'all_season',
        color,
        material: material.trim() || null,
        pattern: pattern.trim() || null,
        style_tags: styleTags,
        brand: brand.trim() || null,
      });

      setItem(response.data);
      const savedForm = mapItemToForm(response.data);
      setItemTitle(savedForm.title);
      setCategory(savedForm.category);
      setSeasonChoices(savedForm.seasonChoices);
      setColor(savedForm.color);
      setMaterial(savedForm.material);
      setPattern(savedForm.pattern);
      setStyleTags(savedForm.styleTags);
      setBrand(savedForm.brand);
      setSaveSuccess(true);
      goBackOrReplace(router, '/closet');
    } catch (error) {
      setError(getApiErrorMessage(error, '옷 정보가 저장되지 않았어요.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!accessToken || !itemId) {
      setError('로그인이 필요해요.');
      return;
    }

    const confirmed = await showConfirmation({
      title: '이 옷을 삭제할까요?',
      body: '옷장에서 사라져요. 코디, 게시글, 마켓에 연결된 옷은 삭제할 수 없을 수 있어요.',
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (!confirmed) {
      return;
    }

    setDeleting(true);
    setError(null);

    try {
      await deleteClothingItem(accessToken, itemId);
      router.replace({
        pathname: '/closet',
        params: {
          deletedItemId: itemId,
          refresh: Date.now().toString(),
        },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CLOTHING_ITEM_IN_USE') {
        setError(await buildDeletionBlockedMessage());
      } else {
        setError(getApiErrorMessage(error, '옷을 삭제하지 못했어요.'));
      }
    } finally {
      setDeleting(false);
    }
  };

  const buildDeletionBlockedMessage = async () => {
    if (!accessToken || !itemId || !user?.id) {
      return getApiErrorMessage(
        new ApiError('Clothing item is in use.', 409, 'CLOTHING_ITEM_IN_USE'),
        '옷을 삭제하지 못했어요.'
      );
    }

    const locations = await loadConnectedLocations(accessToken, itemId, user.id);
    setConnectedLocations(locations);
    setMarketplaceStatus(locations.marketplaceItems[0]?.status ?? null);

    const outfitNames = locations.outfits.map(getOutfitName);
    const postNames = locations.posts.map(getPostName);
    const marketplaceNames = locations.marketplaceItems.map(getMarketplaceName);

    const lines = [
      outfitNames.length > 0 ? `코디에서 사용 중: ${formatReferenceNames(outfitNames)}` : null,
      postNames.length > 0 ? `게시글에서 사용 중: ${formatReferenceNames(postNames)}` : null,
      marketplaceNames.length > 0 ? `마켓에서 사용 중: ${formatReferenceNames(marketplaceNames)}` : null,
    ].filter((line): line is string => Boolean(line));

    if (lines.length === 0) {
      return '삭제할 수 없어요.\n아직 다른 곳에 연결되어 있어요.';
    }

    return `삭제할 수 없어요.\n${lines.join('\n')}\n연결을 먼저 해제해 주세요.`;
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenScrollView contentContainerStyle={{ paddingBottom: layout.bottomInset + 124 }}>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/closet')} />

      <View style={[styles.heroCard, { padding: layout.cardPadding }]}>
        <View style={styles.detailHeader}>
          <View style={styles.detailTitleBlock}>
            <Text style={styles.eyebrow}>옷장</Text>
            <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
              상세
            </Text>
          </View>

          {item ? (
            <View style={styles.dateBlock}>
              <Text style={styles.dateLabel}>등록일</Text>
              <Text style={styles.dateValue}>{formatDetailDate(item.created_at)}</Text>
              {shouldShowUpdatedAt(item) ? (
                <>
                  <Text style={[styles.dateLabel, styles.updatedDateLabel]}>수정일</Text>
                  <Text style={styles.dateValue}>{formatDetailDate(item.updated_at)}</Text>
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        {!isAuthenticated ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>로그인이 필요해요</Text>
            <Text style={styles.noteText}>로그인 후 옷 정보를 수정해요.</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.loadingText}>불러오는 중이에요</Text>
          </View>
        ) : null}

        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={[styles.heroImage, { height: layout.imageHeight }]}
            resizeMode="contain"
          />
        ) : (
          <View style={[styles.heroImage, styles.heroFallback, { height: layout.imageHeight }]} />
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
        <ActionButton
          title="코디 만들러 가기"
          variant="secondary"
          icon="albums-outline"
          style={styles.nextActionButton}
          onPress={() => router.push('/outfit-create')}
        />
      </View>

      {error ? (
        <View style={[styles.banner, styles.errorBanner]}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>정보 수정</Text>

        <TextInput
          style={styles.input}
          value={itemTitle}
          onChangeText={setItemTitle}
          placeholder="옷 이름"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>카테고리</Text>
        <View style={styles.chipWrap}>
          {CATEGORY_OPTIONS.map((option) => (
            <Pressable
              key={option}
              style={[styles.chip, isCategoryOptionActive(category, option) && styles.chipActive]}
              onPress={() => setCategory(option)}
            >
              <Text style={[styles.chipText, isCategoryOptionActive(category, option) && styles.chipTextActive]}>
                {getCategoryLabel(option)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>계절</Text>
        <View style={styles.chipWrap}>
          {SEASON_CHOICES.map((option) => (
            <Pressable
              key={option}
              style={[styles.chip, seasonChoices.includes(option) && styles.chipActive]}
              onPress={() => setSeasonChoices((current) => toggleSeasonChoice(current, option))}
            >
              <Text style={[styles.chipText, seasonChoices.includes(option) && styles.chipTextActive]}>
                {getSeasonLabel(option)}
              </Text>
            </Pressable>
          ))}
          <Pressable
            style={[styles.chip, isAllSeasonSelected(seasonChoices) && styles.chipActive]}
            onPress={() => setSeasonChoices((current) => toggleAllSeasonChoice(current))}
          >
            <Text style={[styles.chipText, isAllSeasonSelected(seasonChoices) && styles.chipTextActive]}>
              사계절
            </Text>
          </Pressable>
        </View>

        <ClothingColorPicker value={color} onChange={setColor} />
        <ClothingMaterialPicker value={material} onChange={setMaterial} />
        <ClothingPatternPicker value={pattern} onChange={setPattern} />
        <ClothingStyleTagPicker value={styleTags} onChange={setStyleTags} />
        <TextInput
          style={styles.input}
          value={brand}
          onChangeText={setBrand}
          placeholder="브랜드"
          placeholderTextColor={colors.muted}
        />

        <View style={styles.connectedCard}>
          <View style={styles.connectedHeader}>
            <View>
              <Text style={styles.connectedTitle}>연결된 곳</Text>
              <Text style={styles.connectedSubtitle}>삭제 전에 연결된 곳을 살펴봐요.</Text>
            </View>
            <View style={styles.connectedCountPill}>
              <Text style={styles.connectedCountText}>
                {connectedLocationsLoading ? '-' : `${connectedLocationCount}개`}
              </Text>
            </View>
          </View>

          {connectedLocationsLoading ? (
            <View style={styles.connectedLoadingRow}>
              <ActivityIndicator size="small" color={colors.text} />
              <Text style={styles.connectedLoadingText}>연결된 항목을 불러오고 있어요</Text>
            </View>
          ) : connectedLocationCount > 0 ? (
            <View style={styles.connectedList}>
              <ConnectedLocationRow
                icon="albums-outline"
                label="코디"
                count={connectedLocations.outfits.length}
                detail={formatReferenceNames(connectedLocations.outfits.map(getOutfitName))}
              />
              <ConnectedLocationRow
                icon="chatbubble-ellipses-outline"
                label="게시글"
                count={connectedLocations.posts.length}
                detail={formatReferenceNames(connectedLocations.posts.map(getPostName))}
              />
              <ConnectedLocationRow
                icon="bag-handle-outline"
                label="마켓"
                count={connectedLocations.marketplaceItems.length}
                detail={formatReferenceNames(connectedLocations.marketplaceItems.map(getMarketplaceName))}
              />
            </View>
          ) : (
            <View style={styles.connectedEmptyRow}>
              <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
              <Text style={styles.connectedEmptyText}>확인되는 연결이 없어요.</Text>
            </View>
          )}

          <Text style={styles.connectedHint}>
            추천 기록은 삭제를 막지 않아요.
          </Text>
        </View>

        <Pressable style={styles.dangerButton} onPress={() => void handleDelete()} disabled={deleting || loading || saving}>
          {deleting ? <ActivityIndicator color="#fff" /> : <Text style={styles.dangerButtonText}>삭제</Text>}
        </Pressable>
      </View>
      </ScreenScrollView>

      <KeyboardAvoidingView
        pointerEvents="box-none"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.stickySaveBarWrap}
      >
        <View style={[styles.stickySaveBar, { paddingBottom: Math.max(layout.bottomInset, spacing.sm) }]}>
          <View style={styles.stickySaveCopy}>
            <Text style={styles.stickySaveTitle}>
              {saveSuccess ? '저장했어요' : hasUnsavedChanges ? '수정한 내용이 있어요' : '수정한 내용 없음'}
            </Text>
            <Text style={styles.stickySaveSubtitle}>
              {saveSuccess ? '변경사항을 반영했어요.' : hasUnsavedChanges ? '저장하면 바로 반영돼요.' : '수정하면 저장할 수 있어요.'}
            </Text>
          </View>
          <Pressable
            style={[
              styles.primaryButton,
              styles.stickyPrimaryButton,
              (saving || loading || deleting || !hasUnsavedChanges) && styles.primaryButtonDisabled,
            ]}
            onPress={() => void handleSave()}
            disabled={saving || loading || deleting || !hasUnsavedChanges}
          >
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>저장</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, paddingBottom: 40 },
  backButton: {
    marginBottom: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: spacing.md,
  },
  detailTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  dateBlock: {
    alignItems: 'flex-end',
    maxWidth: 116,
  },
  dateLabel: {
    fontSize: 10,
    lineHeight: 14,
    ...fontStyles.bold,
    color: colors.muted,
  },
  updatedDateLabel: {
    marginTop: 5,
  },
  dateValue: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.text,
    textAlign: 'right',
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
  heroImage: {
    width: '100%',
    height: 240,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  heroFallback: { backgroundColor: colors.primarySoft },
  saleBadge: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.84)',
  },
  saleBadgeActive: { backgroundColor: colors.success },
  saleBadgeSold: { backgroundColor: colors.danger },
  saleBadgeReserved: { backgroundColor: '#2563eb' },
  saleBadgeDraft: { backgroundColor: '#92400e' },
  saleBadgeText: { ...fontStyles.bold, fontSize: 11, color: '#fff' },
  nextActionButton: {
    marginTop: spacing.md,
  },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.md },
  loadingText: { fontSize: 13, color: colors.muted },
  banner: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
  },
  infoBanner: { backgroundColor: colors.primarySoft },
  errorBanner: { backgroundColor: '#fdecec' },
  infoText: { fontSize: 12, lineHeight: 18, color: colors.text },
  errorText: { fontSize: 12, lineHeight: 18, color: colors.danger },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 18, color: colors.text, marginBottom: 12 },
  inlineHint: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.muted },
  label: { ...fontStyles.bold, marginBottom: 10, fontSize: 14, color: colors.text },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipActive: { backgroundColor: colors.text },
  chipText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  chipTextActive: { color: '#fff' },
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
  connectedCard: {
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    padding: spacing.md,
  },
  connectedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  connectedTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  connectedSubtitle: {
    ...fontStyles.regular,
    marginTop: 3,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  connectedCountPill: {
    minHeight: 28,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  connectedCountText: {
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.text,
  },
  connectedList: {
    gap: 8,
  },
  connectedRow: {
    minHeight: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  connectedIconWrap: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedRowCopy: {
    flex: 1,
    minWidth: 0,
  },
  connectedRowTitle: {
    ...fontStyles.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  connectedRowDetail: {
    ...fontStyles.regular,
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  connectedRowCount: {
    ...fontStyles.bold,
    fontSize: 13,
    color: colors.text,
  },
  connectedLoadingRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  connectedLoadingText: {
    ...fontStyles.bold,
    fontSize: 12,
    color: colors.muted,
  },
  connectedEmptyRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  connectedEmptyText: {
    ...fontStyles.bold,
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSoft,
  },
  connectedHint: {
    ...fontStyles.regular,
    marginTop: spacing.sm,
    fontSize: 10,
    lineHeight: 15,
    color: colors.muted,
  },
  stickySaveBarWrap: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
  },
  stickySaveBar: {
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    ...shadows.soft,
  },
  stickySaveCopy: {
    marginBottom: spacing.sm,
  },
  stickySaveTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  stickySaveSubtitle: {
    ...fontStyles.regular,
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  stickyPrimaryButton: {
    marginTop: 0,
  },
  primaryButtonDisabled: {
    opacity: 0.58,
  },
  primaryButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
  dangerButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  dangerButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
});
