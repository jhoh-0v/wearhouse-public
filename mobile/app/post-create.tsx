import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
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
  getPressedStyle,
} from '../src/components/ui';
import {
  createPost,
  getClothingItems,
  resolveBackendMediaUrl,
  uploadMediaAsset,
} from '../src/services/api';
import { getClothingItemDisplayMeta } from '../src/services/clothing-labels';
import { getApiErrorMessage } from '../src/services/error-messages';
import { buildUploadImageAsset, imagePickerUploadOptions } from '../src/services/image-upload';
import { goBackOrReplace } from '../src/navigation/back';
import { resolveMediaAssetRenderableUrl } from '../src/services/media-url';
import type { ClothingItem, PostVisibility, UploadImageAsset } from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

const VISIBILITY_OPTIONS: PostVisibility[] = ['public', 'private'];

function getVisibilityLabel(value: PostVisibility) {
  return value === 'public' ? '공개' : '비공개';
}

function normalizeHashtags(value: string) {
  const normalized = value
    .split(/[\s,]+/)
    .map((tag) => tag.trim().replace(/^#/, '').toLowerCase())
    .filter(Boolean);

  return Array.from(new Set(normalized)).slice(0, 10);
}

function normalizeParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }

  return value ?? null;
}

function parseItemIds(value: string | string[] | undefined) {
  const rawValue = normalizeParam(value);

  if (!rawValue) {
    return [];
  }

  return Array.from(
    new Set(
      rawValue
        .split(',')
        .map((itemId) => itemId.trim())
        .filter(Boolean)
    )
  );
}

function getItemTitle(item: ClothingItem) {
  return item.title?.trim() || '이름 없는 옷';
}

export default function PostCreateScreen() {
  const { outfitId, itemIds, mediaAssetId, mediaUri } = useLocalSearchParams<{
    outfitId?: string | string[];
    itemIds?: string | string[];
    mediaAssetId?: string | string[];
    mediaUri?: string | string[];
  }>();
  const { accessToken, isAuthenticated } = useSession();
  const layout = useResponsiveLayout();
  const linkedOutfitId = normalizeParam(outfitId);
  const linkedMediaAssetId = normalizeParam(mediaAssetId);
  const linkedMediaUri = normalizeParam(mediaUri);
  const initialItemIds = useMemo(() => parseItemIds(itemIds), [itemIds]);

  const [content, setContent] = useState('');
  const [hashtagText, setHashtagText] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [selectedImage, setSelectedImage] = useState<UploadImageAsset | null>(null);
  const [linkedMediaPreviewUri, setLinkedMediaPreviewUri] = useState<string | null>(linkedMediaUri);
  const [clothingItems, setClothingItems] = useState<ClothingItem[]>([]);
  const [selectedClothingItemIds, setSelectedClothingItemIds] = useState<string[]>(initialItemIds);
  const [loadingItems, setLoadingItems] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedClothingItemIds(initialItemIds);
  }, [initialItemIds]);

  useEffect(() => {
    if (!accessToken) {
      setClothingItems([]);
      return;
    }

    let cancelled = false;

    const loadItems = async () => {
      setLoadingItems(true);

      try {
        const response = await getClothingItems(accessToken, { page: 1, page_size: 100 });

        if (!cancelled) {
          setClothingItems(response.items);
        }
      } catch (nextError) {
        if (!cancelled) {
          setError(getApiErrorMessage(nextError, '옷장 속 옷을 불러오지 못했어요.'));
        }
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

  const selectedItemCount = selectedClothingItemIds.length;
  const previewImageUri = selectedImage?.uri ?? linkedMediaPreviewUri;

  useEffect(() => {
    if (!accessToken || !linkedMediaAssetId) {
      setLinkedMediaPreviewUri(linkedMediaUri);
      return;
    }

    let cancelled = false;

    const loadLinkedMediaPreview = async () => {
      try {
        const imageUri = await resolveMediaAssetRenderableUrl(accessToken, linkedMediaAssetId);
        if (!cancelled) {
          setLinkedMediaPreviewUri(imageUri ?? linkedMediaUri);
        }
      } catch {
        if (!cancelled) {
          setLinkedMediaPreviewUri(linkedMediaUri);
        }
      }
    };

    void loadLinkedMediaPreview();

    return () => {
      cancelled = true;
    };
  }, [accessToken, linkedMediaAssetId, linkedMediaUri]);

  const handleChooseImage = async () => {
    setError(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setError('사진 접근 권한이 필요해요.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync(imagePickerUploadOptions);

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    setSelectedImage(await buildUploadImageAsset(result.assets[0], 'post-image'));
  };

  const toggleClothingItem = (clothingItemId: string) => {
    setSelectedClothingItemIds((current) =>
      current.includes(clothingItemId)
        ? current.filter((itemId) => itemId !== clothingItemId)
        : [...current, clothingItemId]
    );
  };

  const handleSubmit = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (!content.trim()) {
      setError('내용을 입력해 주세요.');
      return;
    }

    if (!selectedImage && !linkedMediaAssetId) {
      setError('사진을 추가해 주세요.');
      return;
    }

    setPending(true);
    setError(null);

    try {
      const mediaAssetIds: string[] = linkedMediaAssetId ? [linkedMediaAssetId] : [];

      if (selectedImage) {
        const uploadResponse = await uploadMediaAsset(accessToken, {
          file: selectedImage,
          media_type: 'image',
        });
        mediaAssetIds.splice(0, mediaAssetIds.length, uploadResponse.data.id);
      }

      await createPost(accessToken, {
        title: null,
        content: content.trim(),
        visibility,
        outfit_id: linkedOutfitId,
        clothing_item_ids: selectedItemCount > 0 ? selectedClothingItemIds : null,
        media_asset_ids: mediaAssetIds,
        hashtags: normalizeHashtags(hashtagText),
      });

      router.replace('/community');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '게시글이 올라가지 않았어요.'));
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={styles.root}>
    <ScreenScrollView contentContainerStyle={styles.scrollContent}>
      <BackButton onPress={() => goBackOrReplace(router, '/community')} style={styles.backButton} />

      <View style={[styles.card, { padding: layout.cardPadding }]}>
        <Text style={styles.eyebrow}>커뮤니티</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>새 게시글</Text>

        {!isAuthenticated ? <InfoBanner title="로그인이 필요해요" body="로그인 후 글을 작성해요." /> : null}

        {linkedOutfitId ? (
          <View style={styles.linkedCard}>
            <Ionicons name="albums-outline" size={18} color={colors.accent} />
            <View style={styles.linkedCopy}>
              <Text style={styles.linkedTitle}>저장 코디 공유</Text>
              <Text style={styles.linkedText}>
                선택한 코디와 옷 {selectedItemCount}개가 함께 연결돼요.
              </Text>
            </View>
          </View>
        ) : null}

        {linkedMediaAssetId ? (
          <View style={styles.linkedCard}>
            <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
            <View style={styles.linkedCopy}>
              <Text style={styles.linkedTitle}>가상 피팅 결과 공유</Text>
              <Text style={styles.linkedText}>피팅 결과가 게시글 사진으로 들어가요.</Text>
            </View>
          </View>
        ) : null}

        <Pressable style={({ pressed }) => [styles.mediaPicker, getPressedStyle(pressed)]} onPress={() => void handleChooseImage()}>
          {previewImageUri ? (
            <Image source={{ uri: previewImageUri }} style={styles.previewImage} resizeMode="cover" />
          ) : (
            <View style={styles.mediaPlaceholder}>
              <Ionicons name="image-outline" size={32} color={colors.textSoft} />
              <Text style={styles.mediaPlaceholderText}>사진 추가</Text>
            </View>
          )}
        </Pressable>

        <TextInput
          style={styles.contentInput}
          value={content}
          onChangeText={setContent}
          placeholder="오늘의 룩을 소개해 주세요"
          placeholderTextColor={colors.muted}
          multiline
          textAlignVertical="top"
        />

        <TextInput
          style={styles.input}
          value={hashtagText}
          onChangeText={setHashtagText}
          placeholder="해시태그 예: dailylook minimal"
          placeholderTextColor={colors.muted}
        />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>연결할 옷</Text>
          <Text style={styles.sectionMeta}>{selectedItemCount}개 선택</Text>
        </View>

        {loadingItems ? (
          <View style={styles.itemLoadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.itemLoadingText}>옷장 속 옷을 불러오고 있어요</Text>
          </View>
        ) : null}

        <View style={styles.itemList}>
          {clothingItems.map((item) => {
            const selected = selectedClothingItemIds.includes(item.id);
            const imageUri = item.image_url ? resolveBackendMediaUrl(item.image_url) : null;

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.itemRow, selected && styles.itemRowSelected, getPressedStyle(pressed)]}
                onPress={() => toggleClothingItem(item.id)}
              >
                {imageUri ? (
                  <Image source={{ uri: imageUri }} style={styles.itemImage} resizeMode="cover" />
                ) : (
                  <ImageFallback label="" icon="shirt-outline" style={[styles.itemImage, styles.itemImageFallback]} />
                )}
                <View style={styles.itemBody}>
                  <Text style={styles.itemTitle}>{getItemTitle(item)}</Text>
                  <Text style={styles.itemMeta}>{getClothingItemDisplayMeta(item)}</Text>
                </View>
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={selected ? colors.accent : colors.textSoft}
                />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.chipWrap}>
          {VISIBILITY_OPTIONS.map((option) => (
            <Pressable
              key={option}
              style={({ pressed }) => [styles.chip, visibility === option && styles.chipActive, getPressedStyle(pressed)]}
              onPress={() => setVisibility(option)}
            >
              <Text style={[styles.chipText, visibility === option && styles.chipTextActive]}>
                {getVisibilityLabel(option)}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? <ErrorBanner message={error} /> : null}

      </View>
    </ScreenScrollView>
    <BottomActionBar>
      <ActionButton
        title="게시"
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
  scrollContent: { paddingBottom: 104 },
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
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  linkedCard: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  linkedCopy: { flex: 1 },
  linkedTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  linkedText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  mediaPicker: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.md,
  },
  previewImage: { width: '100%', height: '100%' },
  mediaPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  mediaPlaceholderText: { ...fontStyles.bold, fontSize: 13, color: colors.textSoft },
  contentInput: {
    minHeight: 150,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    marginBottom: 12,
    backgroundColor: colors.bg,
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  sectionMeta: { ...fontStyles.bold, fontSize: 12, color: colors.accent },
  itemLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  itemLoadingText: { fontSize: 12, color: colors.muted },
  itemList: { gap: 8, marginBottom: spacing.md },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 70,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    padding: 10,
  },
  itemRowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.primarySoft,
  },
  itemImage: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  itemImageFallback: { alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1 },
  itemTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  itemMeta: { marginTop: 3, fontSize: 12, lineHeight: 17, color: colors.muted },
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
  errorText: { marginBottom: 12, fontSize: 12, lineHeight: 18, color: colors.danger },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonDisabled: { opacity: 0.65 },
  primaryButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
});
