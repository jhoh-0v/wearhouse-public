import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  Pressable,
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
import { ActionButton, BackButton, BottomActionBar } from '../src/components/ui';
import { createClothingItem, updateClothingItem, uploadClothingItem } from '../src/services/api';
import { getClothingCategoryLabel } from '../src/services/clothing-labels';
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

const CATEGORY_OPTIONS: ClothingCategory[] = ['top', 'bottom', 'outerwear', 'dress', 'shoes', 'bag', 'accessory'];

function getCategoryLabel(value: ClothingCategory) {
  return getClothingCategoryLabel(value);
}

function getSeasonLabel(value: Season) {
  return {
    spring: '봄',
    summer: '여름',
    fall: '가을',
    winter: '겨울',
    all_season: '사계절',
  }[value];
}

function buildMetadataPatch(
  color: string,
  material: string,
  pattern: string,
  styleTags: string[],
  brand: string,
  category: ClothingCategory | null,
  season: Season | null,
  title: string
) {
  const patch: UpdateClothingItemRequest = {};

  if (category) {
    patch.category = category;
  }

  if (season) {
    patch.season = season;
  }

  if (title.trim()) {
    patch.title = title.trim();
  }

  if (color) {
    patch.color = color;
  }

  if (material.trim()) {
    patch.material = material.trim();
  }

  if (pattern.trim()) {
    patch.pattern = pattern.trim();
  }

  if (styleTags.length > 0) {
    patch.style_tags = styleTags;
  }

  if (brand.trim()) {
    patch.brand = brand.trim();
  }

  return patch;
}

export default function ClosetCreateScreen() {
  const { accessToken, isAuthenticated } = useSession();
  const { showConfirmation } = useConfirmationDialog();
  const layout = useResponsiveLayout();
  const [imageUrl, setImageUrl] = useState('');
  const [selectedImage, setSelectedImage] = useState<UploadImageAsset | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [category, setCategory] = useState<ClothingCategory | null>(null);
  const [color, setColor] = useState('');
  const [material, setMaterial] = useState('');
  const [pattern, setPattern] = useState('');
  const [seasonChoices, setSeasonChoices] = useState<SeasonChoice[]>([]);
  const [styleTags, setStyleTags] = useState<string[]>(['casual']);
  const [brand, setBrand] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

    setSelectedImage(await buildUploadImageAsset(result.assets[0], 'closet-create'));
    setImageUrl('');
  };

  const handleTakePhoto = async () => {
    setError(null);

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

    setSelectedImage(await buildUploadImageAsset(result.assets[0], 'closet-create'));
    setImageUrl('');
  };

  const handleSubmit = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (!selectedImage && !imageUrl.trim()) {
      setError('사진을 선택하거나 사진 주소를 입력해 주세요.');
      return;
    }

    if (!selectedImage && !color) {
      setError('색상을 선택해 주세요.');
      return;
    }

    if (!selectedImage && !category) {
      setError('카테고리를 선택해 주세요.');
      return;
    }

    const canonicalSeason = seasonChoicesToCanonicalSeason(seasonChoices);

    setPending(true);
    setError(null);

    try {
      if (selectedImage) {
        const response = await uploadClothingItem(accessToken, {
          image: selectedImage,
          title: itemTitle.trim() || null,
          category,
          season: canonicalSeason,
        });
        await updateClothingItem(
          accessToken,
          response.data.id,
          buildMetadataPatch(color, material, pattern, styleTags, brand, category, canonicalSeason, itemTitle)
        );
      } else {
        const selectedCategory = category;
        if (!selectedCategory) {
          setError('카테고리를 선택해 주세요.');
          return;
        }

        await createClothingItem(accessToken, {
          image_url: imageUrl.trim(),
          title: itemTitle.trim() || null,
          category: selectedCategory,
          color,
          material: material.trim() || null,
          pattern: pattern.trim() || null,
          season: canonicalSeason ?? 'all_season',
          style_tags: styleTags,
          brand: brand.trim() || null,
        });
      }

      router.replace('/closet');
    } catch (error) {
      setError(getApiErrorMessage(error, '옷을 추가하지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={styles.root}>
    <ScreenScrollView contentContainerStyle={styles.scrollContent}>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/closet')} />

      <View style={[styles.card, { padding: layout.cardPadding }]}>
        <Text style={styles.eyebrow}>옷장</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
          옷 추가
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
            {selectedImage ? '다른 사진 선택' : '사진 선택'}
          </Text>
        </Pressable>

        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
        ) : null}

        <TextInput
          style={styles.input}
          value={imageUrl}
          onChangeText={(value) => {
            setImageUrl(value);
            if (value.trim()) {
              setSelectedImage(null);
            }
          }}
          placeholder="사진 주소"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
        />
        <TextInput
          style={styles.input}
          value={itemTitle}
          onChangeText={setItemTitle}
          placeholder="옷 이름"
          placeholderTextColor={colors.muted}
        />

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

        <Text style={styles.label}>카테고리</Text>
        <View style={styles.chipWrap}>
          {selectedImage ? (
            <Pressable
              style={[styles.chip, category === null && styles.chipActive]}
              onPress={() => setCategory(null)}
            >
              <Text style={[styles.chipText, category === null && styles.chipTextActive]}>
                자동
              </Text>
            </Pressable>
          ) : null}
          {CATEGORY_OPTIONS.map((option) => (
            <Pressable
              key={option}
              style={[styles.chip, category === option && styles.chipActive]}
              onPress={() => setCategory(option)}
            >
              <Text style={[styles.chipText, category === option && styles.chipTextActive]}>
                {getCategoryLabel(option)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>계절</Text>
        <View style={styles.chipWrap}>
          {selectedImage ? (
            <Pressable
              style={[styles.chip, seasonChoices.length === 0 && styles.chipActive]}
              onPress={() => setSeasonChoices([])}
            >
              <Text style={[styles.chipText, seasonChoices.length === 0 && styles.chipTextActive]}>
                자동
              </Text>
            </Pressable>
          ) : null}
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

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

      </View>
    </ScreenScrollView>
    <BottomActionBar>
      <ActionButton
        title="추가하기"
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
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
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
  label: {
    marginTop: 4,
    marginBottom: 10,
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipActive: {
    backgroundColor: colors.text,
  },
  chipText: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.text,
  },
  chipTextActive: {
    color: '#fff',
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
  errorText: {
    marginBottom: 12,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
});
