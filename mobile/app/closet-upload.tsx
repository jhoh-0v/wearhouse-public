import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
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
import { ClothingColorPicker } from '../src/components/clothing-color-picker';
import {
  ClothingMaterialPicker,
  ClothingPatternPicker,
  ClothingStyleTagPicker,
} from '../src/components/clothing-metadata-picker';
import { ScreenScrollView } from '../src/components/screen';
import { BackButton } from '../src/components/ui';
import { ApiError, updateClothingItem, uploadClothingItem } from '../src/services/api';
import { getClothingCategoryLabel } from '../src/services/clothing-labels';
import { getClothingColorLabel } from '../src/services/clothing-colors';
import { getApiErrorMessage } from '../src/services/error-messages';
import { buildUploadImageAsset, imagePickerUploadOptions } from '../src/services/image-upload';
import { goBackOrReplace } from '../src/navigation/back';
import {
  isAllSeasonSelected,
  SEASON_CHOICES,
  SeasonChoice,
  seasonChoicesToCanonicalSeason,
  toggleAllSeasonChoice,
  toggleSeasonChoice,
} from '../src/services/season-selection';
import type {
  ClothingCategory,
  Season,
  UpdateClothingItemRequest,
  UploadImageAsset,
} from '../src/services/types';
import { useConfirmationDialog } from '../src/state/confirmation-dialog-context';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

type Option<TValue> = {
  label: string;
  value: TValue | null;
};

type SelectedUploadImage = {
  image: UploadImageAsset;
  title: string;
  category: ClothingCategory | null;
  seasonChoices: SeasonChoice[];
  color: string;
  material: string;
  pattern: string;
  styleTags: string[];
  brand: string;
};

const CATEGORY_OPTIONS: Option<ClothingCategory>[] = [
  { label: '자동', value: null },
  { label: '상의', value: 'top' },
  { label: '하의', value: 'bottom' },
  { label: '아우터', value: 'outerwear' },
  { label: '원피스', value: 'dress' },
  { label: '신발', value: 'shoes' },
  { label: '가방', value: 'bag' },
  { label: '액세서리', value: 'accessory' },
];

function createSelectedUploadImage(image: UploadImageAsset): SelectedUploadImage {
  return {
    image,
    title: '',
    category: null,
    seasonChoices: [],
    color: '',
    material: '',
    pattern: '',
    styleTags: [],
    brand: '',
  };
}

function getCategoryLabel(value: ClothingCategory | null) {
  return value ? getClothingCategoryLabel(value) : '자동';
}

function getSeasonLabel(value: Season | null) {
  if (value === 'spring') {
    return '봄';
  }
  if (value === 'summer') {
    return '여름';
  }
  if (value === 'fall') {
    return '가을';
  }
  if (value === 'winter') {
    return '겨울';
  }
  if (value === 'all_season') {
    return '사계절';
  }
  return '자동';
}

function buildMetadataPatch(image: SelectedUploadImage) {
  const patch: UpdateClothingItemRequest = {};

  if (image.color) {
    patch.color = image.color;
  }

  if (image.material.trim()) {
    patch.material = image.material.trim();
  }

  if (image.pattern.trim()) {
    patch.pattern = image.pattern.trim();
  }

  if (image.styleTags.length > 0) {
    patch.style_tags = image.styleTags;
  }

  if (image.brand.trim()) {
    patch.brand = image.brand.trim();
  }

  return patch;
}

export default function ClosetUploadScreen() {
  const { accessToken, isAuthenticated } = useSession();
  const { showConfirmation } = useConfirmationDialog();
  const layout = useResponsiveLayout();
  const [selectedImages, setSelectedImages] = useState<SelectedUploadImage[]>([]);
  const [editingImageIndex, setEditingImageIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const editingImage =
    editingImageIndex === null ? null : selectedImages[editingImageIndex] ?? null;

  const updateSelectedImage = (index: number | null, patch: Partial<SelectedUploadImage>) => {
    if (index === null) {
      return;
    }

    setSelectedImages((currentImages) =>
      currentImages.map((image, imageIndex) =>
        imageIndex === index ? { ...image, ...patch } : image
      )
    );
  };

  const handleChooseImage = async () => {
    setError(null);
    setMessage(null);
    setEditingImageIndex(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setError('사진 접근 권한이 필요해요.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      ...imagePickerUploadOptions,
      allowsMultipleSelection: true,
      selectionLimit: 0,
    });

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    const uploadImages = await Promise.all(
      result.assets.map(async (asset, index) =>
        createSelectedUploadImage(
          await buildUploadImageAsset(asset, `closet-upload-${index + 1}`)
        )
      )
    );

    setSelectedImages(uploadImages);
  };

  const handleTakePhoto = async () => {
    setError(null);
    setMessage(null);
    setEditingImageIndex(null);

    const currentPermission = await ImagePicker.getCameraPermissionsAsync();
    const permission =
      currentPermission.granted || !currentPermission.canAskAgain
        ? currentPermission
        : (await showConfirmation({
            title: '카메라 접근을 허용할까요?',
            body: '사진을 촬영해 옷장에 추가하려면 카메라 접근 권한이 필요해요.',
            confirmLabel: '허용',
            icon: 'camera-outline',
          }))
          ? await ImagePicker.requestCameraPermissionsAsync()
          : currentPermission;

    if (!permission.granted) {
      setError('카메라 접근 권한이 필요해요.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync(imagePickerUploadOptions);

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    setSelectedImages([
      createSelectedUploadImage(await buildUploadImageAsset(result.assets[0], 'closet-upload')),
    ]);
  };

  const handleUpload = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (selectedImages.length === 0) {
      setError('사진을 선택해 주세요.');
      return;
    }

    setUploading(true);
    setError(null);
    setMessage(null);

    try {
      const uploadedItemIds: string[] = [];
      const failedUploads: string[] = [];

      for (const [index, selectedImage] of selectedImages.entries()) {
        try {
          const selectedSeason = seasonChoicesToCanonicalSeason(selectedImage.seasonChoices);
          const response = await uploadClothingItem(accessToken, {
            image: selectedImage.image,
            title: selectedImage.title.trim() || null,
            category: selectedImage.category,
            season: selectedSeason,
          });

          const metadataPatch = buildMetadataPatch(selectedImage);
          if (Object.keys(metadataPatch).length > 0) {
            await updateClothingItem(accessToken, response.data.id, metadataPatch);
          }

          uploadedItemIds.push(response.data.id);
        } catch (nextError) {
          failedUploads.push(
            getApiErrorMessage(nextError, `${index + 1}번째 사진을 올리지 못했어요.`)
          );
        }
      }

      if (failedUploads.length > 0) {
        setMessage(
          uploadedItemIds.length > 0 ? `${uploadedItemIds.length}개 사진을 올렸어요.` : null
        );
        setError(failedUploads[0]);
        return;
      }

      setSelectedImages([]);
      setEditingImageIndex(null);
      setMessage(`${uploadedItemIds.length}개 사진을 옷장에 추가했어요.`);

      if (uploadedItemIds.length === 1) {
        router.replace({ pathname: '/closet/[id]', params: { id: uploadedItemIds[0] } });
      } else {
        router.replace('/closet');
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CLOTHING_ITEM_INVALID_METADATA') {
        setError('옷 정보를 읽지 못했어요.');
      } else {
        setError(getApiErrorMessage(error, '사진을 올리지 못했어요.'));
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.safe}>
      <ScreenScrollView>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/closet')} />

        <View style={[styles.card, { padding: layout.cardPadding }]}>
          <Text style={styles.eyebrow}>옷장 추가</Text>
          <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
            사진으로 옷 추가
          </Text>

          {!isAuthenticated ? (
            <View style={styles.noteCard}>
              <Text style={styles.noteTitle}>로그인이 필요해요</Text>
              <Text style={styles.noteText}>로그인 후 옷을 추가해요.</Text>
            </View>
          ) : null}

          <Pressable style={styles.secondaryButton} onPress={() => void handleTakePhoto()}>
            <Ionicons name="camera-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryButtonText}>카메라로 촬영</Text>
          </Pressable>

          <Pressable style={styles.secondaryButton} onPress={() => void handleChooseImage()}>
            <Ionicons name="images-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryButtonText}>
              {selectedImages.length > 0 ? '다른 사진 선택' : '사진 선택'}
            </Text>
          </Pressable>

          {selectedImages.length > 0 ? (
            <View style={styles.previewCard}>
              <Text style={styles.previewCount}>{selectedImages.length}개 선택</Text>
              <Text style={styles.previewHint}>
                사진을 누르면 옷 정보를 따로 설정할 수 있어요.
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.previewList}
              >
                {selectedImages.map((selectedImage, index) => (
                  <Pressable
                    key={`${selectedImage.image.uri}-${index}`}
                    style={styles.previewItem}
                    onPress={() => setEditingImageIndex(index)}
                  >
                    <Image
                      source={{ uri: selectedImage.image.uri }}
                      style={styles.previewImage}
                      resizeMode="cover"
                    />
                    <View style={styles.previewBadge}>
                      <Text style={styles.previewBadgeText}>{index + 1}</Text>
                    </View>
                    <View style={styles.previewMetaRow}>
                      {selectedImage.title.trim() ? (
                        <View style={styles.previewMetaPill}>
                          <Text style={styles.previewMetaText}>{selectedImage.title.trim()}</Text>
                        </View>
                      ) : null}
                      <View style={styles.previewMetaPill}>
                        <Text style={styles.previewMetaText}>
                          {getCategoryLabel(selectedImage.category)}
                        </Text>
                      </View>
                      <View style={styles.previewMetaPill}>
                        <Text style={styles.previewMetaText}>
                          {getSeasonLabel(seasonChoicesToCanonicalSeason(selectedImage.seasonChoices))}
                        </Text>
                      </View>
                      {selectedImage.color ? (
                        <View style={styles.previewMetaPill}>
                          <Text style={styles.previewMetaText}>
                            {getClothingColorLabel(selectedImage.color)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : (
            <View style={styles.noteCard}>
              <Text style={styles.noteTitle}>사진을 선택해 주세요</Text>
            </View>
          )}

          {message ? (
            <View style={[styles.banner, styles.infoBanner]}>
              <Text style={styles.infoText}>{message}</Text>
            </View>
          ) : null}

          {error ? (
            <View style={[styles.banner, styles.errorBanner]}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable style={styles.primaryButton} onPress={() => void handleUpload()} disabled={uploading}>
            {uploading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {selectedImages.length > 1 ? `${selectedImages.length}개 추가하기` : '추가하기'}
              </Text>
            )}
          </Pressable>
        </View>
      </ScreenScrollView>

      <Modal
        transparent
        visible={editingImage !== null}
        animationType="slide"
        onRequestClose={() => setEditingImageIndex(null)}
      >
        <View style={styles.settingModalRoot}>
          <Pressable style={styles.settingModalBackdrop} onPress={() => setEditingImageIndex(null)} />
          <View style={styles.settingSheet}>
            <View style={styles.settingHandle} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.settingTitle}>사진별 설정</Text>
              {editingImage ? (
                <Image
                  source={{ uri: editingImage.image.uri }}
                  style={styles.settingPreviewImage}
                  resizeMode="cover"
                />
              ) : null}

              <Text style={styles.label}>옷 이름</Text>
              <TextInput
                style={styles.input}
                value={editingImage?.title ?? ''}
                onChangeText={(value) => updateSelectedImage(editingImageIndex, { title: value })}
                placeholder="옷 이름"
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>카테고리</Text>
              <View style={styles.chipWrap}>
                {CATEGORY_OPTIONS.map((option) => {
                  const isActive = editingImage?.category === option.value;

                  return (
                    <Pressable
                      key={option.label}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => updateSelectedImage(editingImageIndex, { category: option.value })}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>계절</Text>
              <View style={styles.chipWrap}>
                <Pressable
                  style={[
                    styles.chip,
                    (editingImage?.seasonChoices.length ?? 0) === 0 && styles.chipActive,
                  ]}
                  onPress={() => updateSelectedImage(editingImageIndex, { seasonChoices: [] })}
                >
                  <Text
                    style={[
                      styles.chipText,
                      (editingImage?.seasonChoices.length ?? 0) === 0 && styles.chipTextActive,
                    ]}
                  >
                    자동
                  </Text>
                </Pressable>
                {SEASON_CHOICES.map((option) => {
                  const isActive = editingImage?.seasonChoices.includes(option) ?? false;

                  return (
                    <Pressable
                      key={option}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() =>
                        updateSelectedImage(editingImageIndex, {
                          seasonChoices: toggleSeasonChoice(editingImage?.seasonChoices ?? [], option),
                        })
                      }
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {getSeasonLabel(option)}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  style={[
                    styles.chip,
                    isAllSeasonSelected(editingImage?.seasonChoices ?? []) && styles.chipActive,
                  ]}
                  onPress={() =>
                    updateSelectedImage(editingImageIndex, {
                      seasonChoices: toggleAllSeasonChoice(editingImage?.seasonChoices ?? []),
                    })
                  }
                >
                  <Text
                    style={[
                      styles.chipText,
                      isAllSeasonSelected(editingImage?.seasonChoices ?? []) && styles.chipTextActive,
                    ]}
                  >
                    사계절
                  </Text>
                </Pressable>
              </View>

              <ClothingColorPicker
                value={editingImage?.color ?? ''}
                onChange={(value) => updateSelectedImage(editingImageIndex, { color: value })}
              />

              <ClothingMaterialPicker
                value={editingImage?.material ?? ''}
                onChange={(value) => updateSelectedImage(editingImageIndex, { material: value })}
              />
              <ClothingPatternPicker
                value={editingImage?.pattern ?? ''}
                onChange={(value) => updateSelectedImage(editingImageIndex, { pattern: value })}
              />
              <ClothingStyleTagPicker
                value={editingImage?.styleTags ?? []}
                onChange={(value) => updateSelectedImage(editingImageIndex, { styleTags: value })}
              />
              <TextInput
                style={styles.input}
                value={editingImage?.brand ?? ''}
                onChangeText={(value) => updateSelectedImage(editingImageIndex, { brand: value })}
                placeholder="브랜드"
                placeholderTextColor={colors.muted}
              />

              <Pressable style={styles.primaryButton} onPress={() => setEditingImageIndex(null)}>
                <Text style={styles.primaryButtonText}>완료</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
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
  eyebrow: { ...fontStyles.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent },
  title: { ...fontStyles.bold, marginTop: 10, fontSize: 26, lineHeight: 32, color: colors.text },
  label: { ...fontStyles.bold, marginTop: spacing.md, marginBottom: 10, fontSize: 14, color: colors.text },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    marginBottom: spacing.md,
    backgroundColor: colors.bg,
    color: colors.text,
  },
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
  previewCard: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  previewCount: {
    marginBottom: 4,
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  previewHint: {
    marginBottom: 10,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  previewList: {
    flexDirection: 'row',
    gap: 10,
    paddingRight: 2,
  },
  previewItem: {
    position: 'relative',
    width: 176,
    height: 220,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  previewImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.primarySoft,
  },
  previewBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    backgroundColor: 'rgba(0,0,0,0.64)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBadgeText: {
    fontSize: 11,
    ...fontStyles.bold,
    color: '#fff',
  },
  previewMetaRow: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  previewMetaPill: {
    maxWidth: '100%',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: 'rgba(0,0,0,0.64)',
  },
  previewMetaText: {
    fontSize: 11,
    ...fontStyles.bold,
    color: '#fff',
  },
  noteCard: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  banner: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  infoBanner: { backgroundColor: '#f1f5f9', borderColor: '#cbd5e1' },
  errorBanner: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  infoText: { fontSize: 12, lineHeight: 18, color: colors.text },
  errorText: { fontSize: 12, lineHeight: 18, color: colors.danger },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
  secondaryButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    marginTop: 8,
  },
  secondaryButtonText: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  settingModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  settingModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15,23,42,0.36)',
  },
  settingSheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: spacing.xl,
    backgroundColor: colors.surface,
  },
  settingHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginBottom: spacing.md,
  },
  settingTitle: {
    fontSize: 18,
    lineHeight: 24,
    ...fontStyles.bold,
    color: colors.text,
  },
  settingPreviewImage: {
    width: '100%',
    height: 180,
    borderRadius: radius.lg,
    marginTop: spacing.md,
    backgroundColor: colors.primarySoft,
  },
});
