import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../../src/components/screen';
import { BackButton } from '../../src/components/ui';
import {
  getPosts,
  getPublicUserProfile,
  resolveBackendMediaUrl,
} from '../../src/services/api';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl } from '../../src/services/media-url';
import { goBackOrReplace } from '../../src/navigation/back';
import type { Post, PublicUserProfile } from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

function getParamValue(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
  });
}

export default function PublicUserProfileScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const userId = getParamValue(id);
  const { accessToken } = useSession();
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [mediaPreviewUriByPostId, setMediaPreviewUriByPostId] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !userId) {
      setProfile(null);
      setPosts([]);
      setMediaPreviewUriByPostId({});
      return;
    }

    let cancelled = false;

    const loadProfile = async () => {
      setLoading(true);
      setError(null);

      try {
        const [profileResponse, postsResponse] = await Promise.all([
          getPublicUserProfile(accessToken, userId),
          getPosts(accessToken, {
            page: 1,
            page_size: 20,
            visibility: 'public',
            author_user_id: userId,
            status: 'active',
            sort: 'latest',
          }),
        ]);

        if (cancelled) {
          return;
        }

        setProfile(profileResponse.data);
        setPosts(postsResponse.items);

        const mediaResults = await Promise.all(
          postsResponse.items.map(async (post) => {
            const mediaAssetId = post.media_asset_ids?.[0];
            if (!mediaAssetId) {
              return null;
            }

            try {
              const imageUri = await resolveMediaAssetRenderableUrl(accessToken, mediaAssetId);
              return imageUri ? ([post.id, imageUri] as const) : null;
            } catch {
              return null;
            }
          })
        );

        if (!cancelled) {
          setMediaPreviewUriByPostId(
            Object.fromEntries(
              mediaResults.filter((result): result is readonly [string, string] => result !== null)
            )
          );
        }
      } catch (nextError) {
        if (!cancelled) {
          setError(getApiErrorMessage(nextError, '프로필을 불러오지 못했어요.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [accessToken, userId]);

  const profileImageUri = profile?.profile_image_url ? resolveBackendMediaUrl(profile.profile_image_url) : null;

  return (
    <ScreenScrollView>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/community')} />

      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          {profileImageUri ? (
            <Image source={{ uri: profileImageUri }} style={styles.avatarImage} resizeMode="cover" />
          ) : (
            <Text style={styles.avatarText}>{profile?.display_name.slice(0, 1) ?? 'W'}</Text>
          )}
        </View>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName}>{profile?.display_name ?? '상대방'}</Text>
          <Text style={styles.profileMeta}>게시글 {posts.length}개</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.loadingText}>불러오는 중이에요</Text>
        </View>
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {posts.map((post) => {
        const previewImageUri = mediaPreviewUriByPostId[post.id] ?? null;

        return (
          <Pressable
            key={post.id}
            style={styles.postCard}
            onPress={() => router.push(`/post/${post.id}`)}
          >
            {previewImageUri ? (
              <Image source={{ uri: previewImageUri }} style={styles.postImage} resizeMode="cover" />
            ) : null}
            <View style={styles.postBody}>
              <Text style={styles.postContent} numberOfLines={3}>
                {post.content}
              </Text>
              <Text style={styles.postMeta}>{formatDate(post.created_at)}</Text>
            </View>
          </Pressable>
        );
      })}

      {!loading && !error && posts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>공개 게시글이 없어요</Text>
          <Text style={styles.emptyText}>아직 공개한 글이 없어요.</Text>
        </View>
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.lg,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.lg,
    ...shadows.card,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { ...fontStyles.bold, fontSize: 22, color: colors.text },
  profileCopy: { flex: 1 },
  profileName: { ...fontStyles.bold, fontSize: 20, color: colors.text },
  profileMeta: { marginTop: 5, fontSize: 13, color: colors.muted },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadows.soft,
  },
  loadingText: { fontSize: 13, color: colors.muted },
  postCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
    overflow: 'hidden',
    ...shadows.soft,
  },
  postImage: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: colors.primarySoft,
  },
  postBody: { padding: spacing.lg, gap: 8 },
  postContent: { fontSize: 14, lineHeight: 21, color: colors.text },
  postMeta: { fontSize: 12, color: colors.muted },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  emptyText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  errorText: { marginBottom: spacing.md, fontSize: 12, lineHeight: 18, color: colors.danger },
});
