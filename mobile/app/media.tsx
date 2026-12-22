import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import {
  ActionButton,
  BackButton,
  EmptyState,
  ErrorBanner,
  ImageFallback,
  InfoBanner,
  SkeletonBlock,
  getPressedStyle,
} from '../src/components/ui';
import { getMediaAssets, resolveBackendMediaUrl, uploadMediaAsset } from '../src/services/api';
import { getApiErrorMessage } from '../src/services/error-messages';
import { buildUploadImageAsset, imagePickerUploadOptions } from '../src/services/image-upload';
import { goBackOrReplace } from '../src/navigation/back';
import type { MediaAsset, UploadImageAsset } from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

function formatDate(value: string) {
  return new Date(value).toLocaleString('ko-KR');
}

function getMediaStatusLabel(status: MediaAsset['status']) {
  switch (status) {
    case 'active':
      return '사용 중';
    case 'processing':
      return '처리 중';
    case 'deleted':
      return '삭제됨';
    case 'failed':
      return '실패';
  }
}

export default function MediaScreen() {
  const { accessToken, isAuthenticated } = useSession();
  const layout = useResponsiveLayout();
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [selectedImage, setSelectedImage] = useState<UploadImageAsset | null>(null);
  const [lastUploadedId, setLastUploadedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && items.length === 0;

  const loadMedia = useCallback(async () => {
    if (!accessToken) {
      setItems([]);
      setLoadedOnce(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await getMediaAssets(accessToken, {
        page: 1,
        page_size: 50,
        media_type: 'image',
      });

      setItems(response.items);
      setLoadedOnce(true);
    } catch (error) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(error, '사진을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useFocusEffect(
    useCallback(() => {
      void loadMedia();
    }, [loadMedia])
  );

  const handleChooseImage = async () => {
    setError(null);
    setMessage(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setError('사진 접근 권한이 필요해요.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync(imagePickerUploadOptions);

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    setSelectedImage(await buildUploadImageAsset(result.assets[0], 'media-upload'));
  };

  const handleUpload = async () => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    if (!selectedImage) {
      setError('사진을 선택해 주세요.');
      return;
    }

    setUploading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await uploadMediaAsset(accessToken, {
        file: selectedImage,
        media_type: 'image',
      });

      setItems((current) => [response.data, ...current]);
      setLastUploadedId(response.data.id);
      setSelectedImage(null);
      setMessage('사진을 올렸어요');
    } catch (error) {
      setError(getApiErrorMessage(error, '사진을 올리지 못했어요.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScreenScrollView
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadMedia()}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
        <BackButton onPress={() => goBackOrReplace(router, '/profile')} style={styles.backButton} />

        <View style={[styles.heroCard, { padding: layout.cardPadding }]}>
          <Text style={styles.eyebrow}>사진</Text>
          <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
            내 사진
          </Text>
        </View>

        {!isAuthenticated ? (
          <InfoBanner title="로그인이 필요해요" body="로그인 후 올린 사진을 볼 수 있어요." />
        ) : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>사진 올리기</Text>
          <ActionButton
            title={selectedImage ? '다른 사진 선택' : '사진 선택'}
            variant="ghost"
            icon="images-outline"
            onPress={() => void handleChooseImage()}
          />

          {selectedImage ? (
            <View style={styles.previewCard}>
              <Image
                source={{ uri: selectedImage.uri }}
                style={[styles.previewImage, { height: layout.imageHeight }]}
                resizeMode="cover"
              />
              <Text style={styles.previewMeta}>{selectedImage.fileName}</Text>
              <Text style={styles.previewMeta}>{selectedImage.mimeType}</Text>
            </View>
          ) : (
            <Text style={styles.helperText}>
              JPG, PNG, WEBP 형식을 지원해요.
            </Text>
          )}

          <ActionButton
            title="사진 올리기"
            loading={uploading}
            icon="cloud-upload-outline"
            onPress={() => void handleUpload()}
            disabled={uploading}
            style={styles.uploadButton}
          />
        </View>

        {message ? (
          <View style={[styles.banner, styles.infoBanner]}>
            <Text style={styles.infoText}>{message}</Text>
            <Pressable style={({ pressed }) => [styles.bannerButton, getPressedStyle(pressed)]} onPress={() => goBackOrReplace(router, '/profile')}>
              <Text style={styles.bannerButtonText}>돌아가기</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <ErrorBanner message={error} />
        ) : null}

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>내 사진</Text>
            {loading ? <ActivityIndicator size="small" color={colors.text} /> : null}
          </View>

          {showInitialLoading ? (
            <View style={styles.mediaSkeletonList}>
              {[0, 1].map((index) => (
                <View key={index} style={styles.mediaSkeletonCard}>
                  <SkeletonBlock height={layout.imageHeight} radius={radius.lg} />
                  <SkeletonBlock width="70%" height={12} radius={6} style={styles.skeletonLine} />
                  <SkeletonBlock width="44%" height={11} radius={6} style={styles.skeletonLineShort} />
                </View>
              ))}
            </View>
          ) : items.length > 0 ? (
            items.map((item) => (
              <View key={item.id} style={[styles.mediaCard, lastUploadedId === item.id && styles.mediaCardHighlighted]}>
                {item.storage_url ? (
                  <Image
                    source={{ uri: resolveBackendMediaUrl(item.storage_url) }}
                    style={[styles.mediaImage, { height: layout.imageHeight }]}
                    resizeMode="cover"
                  />
                ) : (
                  <ImageFallback style={[styles.mediaImage, { height: layout.imageHeight }]} />
                )}
                <View style={styles.mediaHeader}>
                  <Text style={styles.mediaTitle}>{item.id}</Text>
                  {lastUploadedId === item.id ? (
                    <View style={styles.newBadge}>
                      <Text style={styles.newBadgeText}>새 사진</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.mediaMeta}>상태: {getMediaStatusLabel(item.status)}</Text>
                <Text style={styles.mediaMeta}>MIME: {item.mime_type}</Text>
                <Text style={styles.mediaMeta}>등록일: {formatDate(item.created_at)}</Text>
              </View>
            ))
          ) : loadedOnce && !error ? (
            <EmptyState title="아직 사진이 없어요" subtitle="게시글이나 코디에 쓸 사진을 추가해 주세요." icon="images-outline" />
          ) : null}
        </View>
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
    padding: spacing.xl,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  eyebrow: { ...fontStyles.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent },
  title: { ...fontStyles.bold, marginTop: 10, fontSize: 26, lineHeight: 32, color: colors.text },
  desc: { marginTop: 10, fontSize: 14, lineHeight: 21, color: colors.muted },
  inlineCode: { ...fontStyles.bold, color: colors.text },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.lg,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  sectionTitle: { ...fontStyles.bold, fontSize: 18, color: colors.text, marginBottom: 12 },
  helperText: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.muted },
  previewCard: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  previewImage: { width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  previewMeta: { marginTop: 8, fontSize: 12, lineHeight: 18, color: colors.muted },
  uploadButton: { marginTop: spacing.md },
  mediaSkeletonList: { gap: spacing.md },
  mediaSkeletonCard: {
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  skeletonLine: { marginTop: spacing.md },
  skeletonLineShort: { marginTop: spacing.sm },
  mediaCard: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  mediaCardHighlighted: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  mediaHeader: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  mediaImage: { width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  mediaTitle: { ...fontStyles.bold, flex: 1, fontSize: 13, color: colors.text },
  newBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  newBadgeText: { ...fontStyles.bold, fontSize: 11, color: '#fff' },
  mediaMeta: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  emptyText: { fontSize: 13, lineHeight: 20, color: colors.muted },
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
  bannerButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerButtonText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  primaryButton: {
    marginTop: spacing.md,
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  secondaryButtonText: { ...fontStyles.bold, fontSize: 13, color: colors.text },
});
