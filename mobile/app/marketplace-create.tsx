import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import { ActionButton, BackButton, BottomActionBar } from '../src/components/ui';
import {
  createMarketplaceItem,
  getClothingItems,
  getMarketplaceItems,
  updateMarketplaceItem,
} from '../src/services/api';
import { getClothingCategoryLabel } from '../src/services/clothing-labels';
import { getClothingColorLabel } from '../src/services/clothing-colors';
import { getApiErrorMessage } from '../src/services/error-messages';
import { goBackOrReplace } from '../src/navigation/back';
import { resolveRenderableMediaUrl } from '../src/services/media-url';
import type {
  ClothingItem,
  MarketplaceCondition,
  MarketplaceItem,
  MarketplaceStatus,
} from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

const CONDITION_OPTIONS: MarketplaceCondition[] = ['new', 'like_new', 'good', 'fair', 'worn'];
const UNAVAILABLE_LISTING_STATUSES: MarketplaceStatus[] = ['draft', 'active', 'reserved', 'sold'];
const MARKETPLACE_CURRENCY = 'KRW';

function normalizeWonAmountInput(value: string) {
  return value.replace(/\D/g, '');
}

function formatWonAmountInput(value: string) {
  const normalized = normalizeWonAmountInput(value);

  if (!normalized) {
    return '';
  }

  return normalized.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function getConditionLabel(value: MarketplaceCondition) {
  return {
    new: '새 상품',
    like_new: '거의 새 상품',
    good: '좋음',
    fair: '보통',
    worn: '사용감 있음',
  }[value];
}

function getItemTitle(item: ClothingItem) {
  if (item.title?.trim()) {
    return item.title.trim();
  }

  return [
    item.brand,
    getClothingColorLabel(item.color),
    getClothingCategoryLabel(item.category),
  ].filter(Boolean).join(' / ') || '이름 없는 옷';
}

function getSeasonLabel(value: ClothingItem['season']) {
  return {
    spring: '봄',
    summer: '여름',
    fall: '가을',
    winter: '겨울',
    all_season: '사계절',
  }[value];
}

export default function MarketplaceCreateScreen() {
  const { accessToken, isAuthenticated, user } = useSession();
  const layout = useResponsiveLayout();
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [imageUriByItemId, setImageUriByItemId] = useState<Record<string, string>>({});
  const [unavailableListingCount, setUnavailableListingCount] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState<MarketplaceCondition>('new');
  const [createdItem, setCreatedItem] = useState<MarketplaceItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clearErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (clearErrorTimerRef.current) {
      clearTimeout(clearErrorTimerRef.current);
      clearErrorTimerRef.current = null;
    }

    if (error) {
      clearErrorTimerRef.current = setTimeout(() => {
        setError(null);
      }, 3500);
    }

    return () => {
      if (clearErrorTimerRef.current) {
        clearTimeout(clearErrorTimerRef.current);
        clearErrorTimerRef.current = null;
      }
    };
  }, [error]);

  useEffect(() => {
    if (!accessToken || !user?.id) {
      setClosetItems([]);
      setImageUriByItemId({});
      setUnavailableListingCount(0);
      return;
    }

    let cancelled = false;

    const loadItems = async () => {
      setLoading(true);
      setError(null);

      try {
        const [closetResponse, ...listingResponses] = await Promise.all([
          getClothingItems(accessToken, { page: 1, page_size: 100 }),
          ...UNAVAILABLE_LISTING_STATUSES.map((status) =>
            getMarketplaceItems(accessToken, {
              page: 1,
              page_size: 100,
              seller_user_id: user.id,
              status,
            })
          ),
        ]);
        const unavailableClothingItemIds = new Set(
          listingResponses.flatMap((response) => response.items.map((item) => item.clothing_item_id))
        );
        const availableClosetItems = closetResponse.items.filter(
          (item) => !unavailableClothingItemIds.has(item.id)
        );
        const imageUriEntries = await Promise.all(
          availableClosetItems.map(async (item) => {
            try {
              const imageUri = await resolveRenderableMediaUrl(accessToken, item.image_url);
              return imageUri ? ([item.id, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        );

        if (!cancelled) {
          setClosetItems(availableClosetItems);
          setImageUriByItemId(
            Object.fromEntries(
              imageUriEntries.filter((entry): entry is readonly [string, string] => entry !== null)
            )
          );
          setUnavailableListingCount(unavailableClothingItemIds.size);
          setSelectedItemId((currentSelectedItemId) =>
            currentSelectedItemId && unavailableClothingItemIds.has(currentSelectedItemId)
              ? null
              : currentSelectedItemId
          );
        }
      } catch (nextError) {
        if (!cancelled) {
          setError(getApiErrorMessage(nextError, '옷장을 불러오지 못했어요.'));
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

  const handleUpload = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (!selectedItemId) {
      setError('판매할 옷을 선택해 주세요.');
      return;
    }

    if (!title.trim()) {
      setError('제목을 입력해 주세요.');
      return;
    }

    const normalizedPriceText = normalizeWonAmountInput(price);
    const normalizedPrice = Number(normalizedPriceText);
    if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
      setError('가격을 확인해 주세요.');
      return;
    }

    setPending(true);
    setError(null);

    try {
      const nextPayload = {
        title: title.trim(),
        description: description.trim() || null,
        price: normalizedPrice,
        condition,
      };

      const draftItem = createdItem
        ? (await updateMarketplaceItem(accessToken, createdItem.id, nextPayload)).data
        : (
            await createMarketplaceItem(accessToken, {
              clothing_item_id: selectedItemId,
              ...nextPayload,
              currency: MARKETPLACE_CURRENCY,
            })
          ).data;

      setCreatedItem(draftItem);
      await updateMarketplaceItem(accessToken, draftItem.id, { status: 'active' });
      router.replace('/marketplace');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '상품을 올리지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={styles.root}>
    <ScreenScrollView contentContainerStyle={styles.scrollContent}>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/marketplace')} />

      <View style={[styles.card, { padding: layout.cardPadding }]}>
        <Text style={styles.eyebrow}>마켓</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
          판매글 저장
        </Text>

        {!isAuthenticated ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>로그인이 필요해요</Text>
            <Text style={styles.noteText}>로그인 후 판매글을 작성해요.</Text>
          </View>
        ) : null}

        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="판매글 제목"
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
        <TextInput
          style={styles.input}
          value={formatWonAmountInput(price)}
          onChangeText={(value) => setPrice(normalizeWonAmountInput(value))}
          placeholder="가격"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
        />

        <Text style={styles.label}>상품 상태</Text>
        <View style={styles.chipWrap}>
          {CONDITION_OPTIONS.map((option) => (
            <Pressable
              key={option}
              style={[styles.chip, condition === option && styles.chipActive]}
              onPress={() => setCondition(option)}
            >
              <Text style={[styles.chipText, condition === option && styles.chipTextActive]}>
                {getConditionLabel(option)}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>판매할 옷</Text>
          {loading ? <ActivityIndicator size="small" color={colors.text} /> : null}
        </View>

        <View style={styles.itemList}>
          {closetItems.map((item) => (
            (() => {
              const categoryLabel = getClothingCategoryLabel(item.category);
              const seasonLabel = getSeasonLabel(item.season);

              return (
                <Pressable
                  key={item.id}
                  style={[styles.itemCard, selectedItemId === item.id && styles.itemCardSelected]}
                  onPress={() => {
                    if (!createdItem) {
                      setSelectedItemId(item.id);
                    }
                  }}
                  disabled={Boolean(createdItem)}
                >
                  {imageUriByItemId[item.id] ? (
                    <Image
                      source={{ uri: imageUriByItemId[item.id] }}
                      style={styles.itemImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.itemImage, styles.itemImageFallback]}>
                      <Ionicons name="image-outline" size={18} color={colors.muted} />
                    </View>
                  )}
                  <View style={styles.itemBody}>
                    <Text style={styles.itemTitle}>{getItemTitle(item)}</Text>
                    <Text style={styles.itemMeta}>
                      {[categoryLabel, seasonLabel].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Ionicons
                    name={selectedItemId === item.id ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={selectedItemId === item.id ? colors.text : colors.muted}
                  />
                </Pressable>
              );
            })()
          ))}
        </View>

        {unavailableListingCount > 0 ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>이미 판매글이 있는 옷은 제외했어요</Text>
            <Text style={styles.noteText}>이미 판매글이 있는 옷은 다시 등록할 수 없어요.</Text>
          </View>
        ) : null}

        {!loading && closetItems.length === 0 ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>판매할 옷이 없어요</Text>
            <Text style={styles.noteText}>옷장에 판매할 옷을 먼저 추가해 주세요.</Text>
          </View>
        ) : null}

      </View>
    </ScreenScrollView>
    {error ? (
      <View
        pointerEvents="none"
        style={[
          styles.errorToast,
          { bottom: Math.max(layout.bottomInset, spacing.md) + 76 },
        ]}
      >
        <Ionicons name="alert-circle-outline" size={17} color={colors.danger} />
        <Text style={styles.errorText}>{error}</Text>
      </View>
    ) : null}
    <BottomActionBar>
      <ActionButton
        title={pending ? '올리는 중' : '올리기'}
        loading={pending}
        onPress={() => void handleUpload()}
        disabled={pending}
      />
    </BottomActionBar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { paddingBottom: 132 },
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
    marginBottom: spacing.lg,
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: colors.text,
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
  multilineInput: { minHeight: 88, paddingTop: 14, textAlignVertical: 'top' },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  errorToast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.28)',
    backgroundColor: '#fef2f2',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    ...shadows.float,
  },
  label: { ...fontStyles.bold, marginTop: 4, marginBottom: 10, fontSize: 14, color: colors.text },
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 16, color: colors.text },
  itemList: { gap: 10, marginBottom: spacing.md },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    backgroundColor: colors.bg,
  },
  itemCardSelected: { borderColor: colors.text, backgroundColor: colors.primarySoft },
  itemImage: {
    width: 58,
    height: 58,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  itemImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: { flex: 1 },
  itemTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  itemMeta: { marginTop: 4, fontSize: 11, color: colors.muted },
  errorText: { flex: 1, fontSize: 12, lineHeight: 18, color: colors.danger },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  publishButton: { marginTop: 10 },
  primaryButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
});
