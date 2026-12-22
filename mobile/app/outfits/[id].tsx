import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../../src/components/screen';
import {
  ActionButton,
  BackButton,
  EmptyState,
  ErrorBanner,
  ImageFallback,
  InfoBanner,
  SkeletonBlock,
  getPressedStyle,
} from '../../src/components/ui';
import {
  ApiError,
  deleteOutfit,
  getClothingItems,
  getOutfit,
  getPosts,
  resolveBackendMediaUrl,
} from '../../src/services/api';
import {
  getClothingItemDisplayMeta,
  getClothingMaterialLabel,
  getClothingPatternLabel,
} from '../../src/services/clothing-labels';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl, resolveRenderableMediaUrl } from '../../src/services/media-url';
import { goBackOrReplace } from '../../src/navigation/back';
import type { ClothingItem, Outfit, Post } from '../../src/services/types';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function getClothingItemName(item: ClothingItem) {
  return item.title?.trim() || '이름 없는 옷';
}

function formatReferenceNames(names: string[]) {
  if (names.length === 0) {
    return '';
  }

  const visibleNames = names.slice(0, 3).join(', ');
  return names.length > 3 ? `${visibleNames} 외 ${names.length - 3}개` : visibleNames;
}

function getPostName(post: Post) {
  return post.content.trim().slice(0, 24) || '내용 없는 게시글';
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

export default function OutfitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const outfitId = Array.isArray(id) ? id[0] : id;
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation } = useConfirmationDialog();

  const [outfit, setOutfit] = useState<Outfit | null>(null);
  const [clothingItems, setClothingItems] = useState<ClothingItem[]>([]);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [imageUriByClothingItemId, setImageUriByClothingItemId] = useState<Record<string, string>>({});
  const [heroImageLoadFailed, setHeroImageLoadFailed] = useState(false);
  const [brokenClothingImageIds, setBrokenClothingImageIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !outfitId) {
      setOutfit(null);
      setClothingItems([]);
      setPreviewImageUri(null);
      setImageUriByClothingItemId({});
      setHeroImageLoadFailed(false);
      setBrokenClothingImageIds({});
      setError(null);
      return;
    }

    let cancelled = false;

    const loadOutfit = async () => {
      setLoading(true);
      setError(null);

      try {
        const outfitResponse = await getOutfit(accessToken, outfitId);
        const nextOutfit = outfitResponse.data;
        const previewMediaAssetId = nextOutfit.preview_media_asset_id;
        const [nextClothingItems, nextPreviewImageUri] = await Promise.all([
          getReferencedClothingItems(accessToken, nextOutfit.clothing_item_ids),
          previewMediaAssetId
            ? (async () => {
                try {
                  return await resolveMediaAssetRenderableUrl(accessToken, previewMediaAssetId);
                } catch {
                  return null;
                }
              })()
            : Promise.resolve(null),
        ]);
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

        if (cancelled) {
          return;
        }

        setOutfit(nextOutfit);
        setClothingItems(nextClothingItems);
        setPreviewImageUri(nextPreviewImageUri);
        setHeroImageLoadFailed(false);
        setBrokenClothingImageIds({});
        setImageUriByClothingItemId(
          Object.fromEntries(clothingImageEntries.filter((entry): entry is readonly [string, string] => entry !== null))
        );
      } catch (nextError) {
        if (!cancelled) {
          setError(getApiErrorMessage(nextError, '코디 상세를 불러오지 못했어요.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadOutfit();

    return () => {
      cancelled = true;
    };
  }, [accessToken, outfitId]);

  const clothingItemMap = useMemo(
    () => new Map(clothingItems.map((item) => [item.id, item])),
    [clothingItems]
  );

  const outfitItems = useMemo(
    () =>
      (outfit?.clothing_item_ids ?? [])
        .map((clothingItemId) => clothingItemMap.get(clothingItemId))
        .filter((item): item is ClothingItem => Boolean(item)),
    [clothingItemMap, outfit]
  );

  const representativeImageUri =
    previewImageUri ??
    (() => {
      const representativeItem = outfitItems.find((item) =>
        Boolean(imageUriByClothingItemId[item.id] ?? item.image_url)
      );
      return representativeItem
        ? imageUriByClothingItemId[representativeItem.id] ?? resolveBackendMediaUrl(representativeItem.image_url)
        : null;
    })();
  const representativeImageSourceUri =
    representativeImageUri && !heroImageLoadFailed ? representativeImageUri : null;

  const handleShareOutfit = () => {
    if (!outfit) {
      return;
    }

    router.push({
      pathname: '/post-create',
      params: {
        outfitId: outfit.id,
        itemIds: outfit.clothing_item_ids.join(','),
        ...(outfit.preview_media_asset_id ? { mediaAssetId: outfit.preview_media_asset_id } : {}),
      },
    });
  };

  const handleDeleteOutfit = async () => {
    if (!accessToken || !outfit || deleting) {
      return;
    }

    const confirmed = await showConfirmation({
      title: '이 코디를 삭제할까요?',
      body: '삭제한 코디는 목록에서 사라져요. 게시글이나 추천에 연결된 코디는 삭제할 수 없을 수 있어요.',
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (confirmed) {
      void submitDeleteOutfit();
    }
  };

  const submitDeleteOutfit = async () => {
    if (!accessToken || !outfit) {
      return;
    }

    setDeleting(true);
    setError(null);

    try {
      await deleteOutfit(accessToken, outfit.id);
      goBackOrReplace(router, '/outfits');
    } catch (nextError) {
      if (nextError instanceof ApiError && nextError.code === 'OUTFIT_IN_USE') {
        setError(await buildOutfitDeletionBlockedMessage(outfit.id));
      } else {
        setError(getApiErrorMessage(nextError, '코디를 삭제하지 못했어요.'));
      }
    } finally {
      setDeleting(false);
    }
  };

  const buildOutfitDeletionBlockedMessage = async (targetOutfitId: string) => {
    if (!accessToken || !user?.id) {
      return '게시글이나 추천에 연결된 코디는 삭제할 수 없어요.';
    }

    const postsResult = await Promise.allSettled([
      getPosts(accessToken, {
        page: 1,
        page_size: 100,
        author_user_id: user.id,
      }),
    ]);
    const postNames =
      postsResult[0].status === 'fulfilled'
        ? postsResult[0].value.items
            .filter((post) => post.status !== 'deleted')
            .filter((post) => post.outfit_id === targetOutfitId)
            .map(getPostName)
        : [];

    if (postNames.length > 0) {
      return `게시글에서 사용 중이에요.\n${formatReferenceNames(postNames)}\n연결을 먼저 해제해 주세요.`;
    }

    return '게시글이나 최근 추천에 연결된 코디는 삭제할 수 없어요.';
  };

  return (
    <ScreenScrollView>
      <BackButton onPress={() => goBackOrReplace(router, '/outfits')} style={styles.backButton} />

      <View style={[styles.heroCard, { padding: layout.cardPadding }]}>
        <Text style={styles.eyebrow}>코디</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
          {outfit?.name || '이름 없는 코디'}
        </Text>
        {outfit?.description ? <Text style={styles.description}>{outfit.description}</Text> : null}

        {representativeImageSourceUri ? (
          <Image
            source={{ uri: representativeImageSourceUri }}
            style={[styles.heroImage, { height: Math.min(layout.height * 0.58, 520) }]}
            resizeMode="contain"
            onError={() => setHeroImageLoadFailed(true)}
          />
        ) : (
          <ImageFallback
            label="코디 사진 준비 중"
            icon="albums-outline"
            style={[styles.heroImage, styles.heroImageFallback, { height: Math.min(layout.height * 0.58, 520) }]}
          />
        )}

        {outfit ? (
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>옷 수</Text>
                <Text style={styles.summaryValue}>{outfit.clothing_item_ids.length}개</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>등록일</Text>
                <Text style={styles.summaryValue}>{formatDate(outfit.created_at)}</Text>
              </View>
            </View>

            <ActionButton
              title="이 코디로 가상 피팅"
              variant="secondary"
              icon="scan-outline"
              onPress={() =>
                router.push({
                  pathname: '/virtual-fitting',
                  params: {
                    itemIds: outfit.clothing_item_ids.join(','),
                    sourceOutfitId: outfit.id,
                  },
                })
              }
              style={styles.tryOnButton}
            />
            <ActionButton title="게시글로 공유" icon="share-social-outline" onPress={handleShareOutfit} style={styles.shareButton} />

            <ActionButton
              title="코디 삭제"
              variant="ghost"
              icon="trash-outline"
              loading={deleting}
              onPress={handleDeleteOutfit}
              disabled={deleting}
              style={styles.deleteButton}
              iconColor={colors.danger}
            />
          </>
        ) : null}
      </View>

      {!isAuthenticated ? (
        <InfoBanner title="로그인이 필요해요" body="로그인 후 저장한 코디를 봐요." />
      ) : null}

      {loading ? (
        <View style={styles.loadingCard}>
          <SkeletonBlock height={160} radius={radius.lg} />
          <SkeletonBlock width="70%" height={13} radius={7} style={styles.skeletonLine} />
          <SkeletonBlock width="48%" height={12} radius={6} style={styles.skeletonLineShort} />
        </View>
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {outfit ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>구성한 옷</Text>
            <Text style={styles.sectionMeta}>{outfitItems.length}개</Text>
          </View>

          <View style={styles.itemList}>
            {outfitItems.map((item) => {
              const imageUri = imageUriByClothingItemId[item.id] ?? resolveBackendMediaUrl(item.image_url);
              const itemImageUri = imageUri && !brokenClothingImageIds[item.id] ? imageUri : null;

              return (
                <Pressable key={item.id} style={({ pressed }) => [styles.itemCard, getPressedStyle(pressed)]}>
                  {itemImageUri ? (
                    <Image
                      source={{ uri: itemImageUri }}
                      style={styles.itemImage}
                      resizeMode="cover"
                      onError={() => setBrokenClothingImageIds((current) => ({ ...current, [item.id]: true }))}
                    />
                  ) : (
                    <ImageFallback label="" icon="shirt-outline" style={[styles.itemImage, styles.itemImageFallback]} />
                  )}
                  <View style={styles.itemBody}>
                    <Text style={styles.itemTitle}>{getClothingItemName(item)}</Text>
                    <Text style={styles.itemMeta}>{getClothingItemDisplayMeta(item)}</Text>
                    <Text style={styles.itemSubMeta}>
                      {getClothingMaterialLabel(item.material) || '소재 미입력'} /{' '}
                      {getClothingPatternLabel(item.pattern) || '패턴 미입력'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {outfitItems.length === 0 ? (
            <EmptyState title="표시할 옷이 없어요" subtitle="이 코디에 연결된 옷을 찾지 못했어요." icon="shirt-outline" />
          ) : null}
        </>
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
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
  description: { marginTop: 8, fontSize: 14, lineHeight: 21, color: colors.muted },
  heroImage: {
    width: '100%',
    borderRadius: radius.md,
    marginTop: spacing.lg,
    backgroundColor: colors.surfaceSoft,
  },
  heroImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  summaryItem: {
    flex: 1,
    minHeight: 64,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: colors.line,
  },
  summaryLabel: { ...fontStyles.bold, fontSize: 12, color: colors.muted },
  summaryValue: { ...fontStyles.bold, marginTop: 4, fontSize: 14, color: colors.text },
  tryOnButton: {
    marginTop: spacing.lg,
  },
  shareButton: {
    marginTop: spacing.sm,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
  deleteButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  deleteButtonText: { ...fontStyles.bold, fontSize: 14, color: colors.danger },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  loadingText: { fontSize: 13, color: colors.muted },
  skeletonLine: { marginTop: spacing.md },
  skeletonLineShort: { marginTop: spacing.sm },
  errorText: { marginBottom: spacing.md, fontSize: 12, lineHeight: 18, color: colors.danger },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 16, color: colors.text },
  sectionMeta: { ...fontStyles.bold, fontSize: 12, color: colors.accent },
  itemList: { gap: 10, marginBottom: spacing.lg },
  itemCard: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  itemImage: {
    width: 74,
    height: 74,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  itemImageFallback: { alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1, justifyContent: 'center' },
  itemTitle: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  itemMeta: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.textSoft },
  itemSubMeta: { marginTop: 2, fontSize: 12, lineHeight: 18, color: colors.muted },
});
