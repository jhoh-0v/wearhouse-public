import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import { BackButton, EmptyState, ErrorBanner, GridSkeleton, getPressedStyle } from '../src/components/ui';
import {
  getBookmarkedPosts,
  getBlockedUsers,
  getHiddenPosts,
  getPosts,
  unhidePost,
  unblockUser,
} from '../src/services/api';
import { getApiErrorMessage } from '../src/services/error-messages';
import { resolveMediaAssetRenderableUrl } from '../src/services/media-url';
import { goBackOrReplace } from '../src/navigation/back';
import type { Post, UserBlockResponseData } from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, spacing } from '../src/theme/tokens';

const libraryViews = [
  { id: 'mine', label: '내 글', icon: 'grid-outline' },
  { id: 'saved', label: '저장', icon: 'bookmark-outline' },
  { id: 'liked', label: '좋아요', icon: 'heart-outline' },
  { id: 'hidden', label: '숨김', icon: 'eye-off-outline' },
  { id: 'blocked', label: '차단', icon: 'ban-outline' },
] as const;

type LibraryView = (typeof libraryViews)[number]['id'];

function isLibraryView(value: string | undefined): value is LibraryView {
  return libraryViews.some((view) => view.id === value);
}

function getPostTitle(post: Post) {
  return post.content.trim() || '게시글';
}

export default function CommunityLibraryScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const requestedView = Array.isArray(params.view) ? params.view[0] : params.view;
  const initialView = isLibraryView(requestedView) ? requestedView : 'saved';
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated, user } = useSession();

  const [selectedView, setSelectedView] = useState<LibraryView>(initialView);
  const [posts, setPosts] = useState<Post[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserBlockResponseData[]>([]);
  const [mediaPreviewUriByPostId, setMediaPreviewUriByPostId] = useState<Record<string, string>>({});
  const [brokenPostIds, setBrokenPostIds] = useState<Record<string, boolean>>({});
  const [unblockingUserId, setUnblockingUserId] = useState<string | null>(null);
  const [unhidingPostId, setUnhidingPostId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedView, setLoadedView] = useState<LibraryView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLibraryView(requestedView)) {
      setSelectedView(requestedView);
    }
  }, [requestedView]);

  const gridGap = 2;
  const gridItemSize = Math.floor((layout.width - layout.screenPadding * 2 - gridGap * 2) / 3);
  const selectedViewMeta = libraryViews.find((view) => view.id === selectedView) ?? libraryViews[0];
  const supportsGrid = selectedView === 'mine' || selectedView === 'saved' || selectedView === 'liked' || selectedView === 'hidden';
  const loadedCurrentView = loadedView === selectedView;
  const hasCurrentViewContent = loadedCurrentView && (
    selectedView === 'blocked' ? blockedUsers.length > 0 : supportsGrid && posts.length > 0
  );
  const showInitialLoading = isAuthenticated && (loading || !loadedCurrentView) && !hasCurrentViewContent;

  const loadPosts = useCallback(async () => {
    if (!accessToken) {
      setPosts([]);
      setBlockedUsers([]);
      setMediaPreviewUriByPostId({});
      setBrokenPostIds({});
      setLoadedView(null);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (selectedView === 'blocked') {
        const response = await getBlockedUsers(accessToken, { page: 1, page_size: 100 });
        setBlockedUsers(response.items);
        setPosts([]);
        setMediaPreviewUriByPostId({});
        setBrokenPostIds({});
        setLoadedView(selectedView);
        return;
      }

      const response =
        selectedView === 'saved'
          ? await getBookmarkedPosts(accessToken, { page: 1, page_size: 60 })
          : selectedView === 'hidden'
            ? await getHiddenPosts(accessToken, { page: 1, page_size: 60 })
            : await getPosts(accessToken, {
                page: 1,
                page_size: 100,
                visibility: selectedView === 'mine' ? undefined : 'public',
                author_user_id: selectedView === 'mine' ? user?.id : undefined,
                status: 'active',
                sort: 'latest',
              });
      const nextPosts = selectedView === 'liked'
        ? response.items.filter((post) => post.liked_by_me)
        : response.items;

      setBlockedUsers([]);
      setPosts(nextPosts);

      const mediaResults = await Promise.all(
        nextPosts.map(async (post) => {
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

      setMediaPreviewUriByPostId(
        Object.fromEntries(mediaResults.filter((result): result is readonly [string, string] => result !== null))
      );
      setBrokenPostIds({});
      setLoadedView(selectedView);
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '저장한 커뮤니티 글을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedView, user?.id]);

  const handleUnblockUser = async (blockedUserId: string) => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    setUnblockingUserId(blockedUserId);
    setError(null);
    try {
      await unblockUser(accessToken, blockedUserId);
      setBlockedUsers((current) => current.filter((item) => item.blocked_user_id !== blockedUserId));
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '차단을 해제하지 못했어요.'));
    } finally {
      setUnblockingUserId(null);
    }
  };

  const handleUnhidePost = async (postId: string) => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    setUnhidingPostId(postId);
    setError(null);
    try {
      await unhidePost(accessToken, postId);
      setPosts((current) => current.filter((item) => item.id !== postId));
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '숨긴 게시글 해제에 실패했어요.'));
    } finally {
      setUnhidingPostId(null);
    }
  };

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  const emptyCopy = useMemo(() => {
    if (selectedView === 'mine') {
      return {
        title: '작성한 글이 없어요',
        subtitle: '커뮤니티에 올린 스타일이 여기에 모여요.',
        icon: 'grid-outline' as const,
      };
    }

    if (selectedView === 'saved') {
      return {
        title: '저장한 글이 없어요',
        subtitle: '마음에 드는 스타일을 저장하면 여기에 모여요.',
        icon: 'bookmark-outline' as const,
      };
    }

    if (selectedView === 'liked') {
      return {
        title: '좋아요한 글이 없어요',
        subtitle: '좋아요한 스타일을 한눈에 볼 수 있어요.',
        icon: 'heart-outline' as const,
      };
    }

    if (selectedView === 'hidden') {
      return {
        title: '숨긴 글이 없어요',
        subtitle: '피드에서 숨긴 게시글을 여기에서 관리해요.',
        icon: 'eye-off-outline' as const,
      };
    }

    return {
      title: '차단한 사용자가 없어요',
      subtitle: '차단한 사용자는 이곳에서 확인하고 해제할 수 있어요.',
      icon: 'ban-outline' as const,
    };
  }, [selectedView]);

  return (
    <ScreenScrollView>
      <BackButton onPress={() => goBackOrReplace(router, '/profile')} style={styles.backButton} />

      <View style={styles.headerCard}>
        <Text style={styles.eyebrow}>COMMUNITY</Text>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>저장한 커뮤니티</Text>
        <Text style={styles.subtitle}>저장하고 반응한 스타일을 모아봐요.</Text>
      </View>

      {!isAuthenticated ? (
        <ErrorBanner message="로그인 후 저장한 커뮤니티 글을 볼 수 있어요." />
      ) : null}

      <View style={styles.tabBar}>
        {libraryViews.map((view) => {
          const selected = view.id === selectedView;

          return (
            <Pressable
              key={view.id}
              accessibilityRole="button"
              accessibilityState={selected ? { selected: true } : undefined}
              style={({ pressed }) => [styles.tabItem, selected && styles.tabItemActive, getPressedStyle(pressed)]}
              onPress={() => setSelectedView(view.id)}
            >
              <Ionicons name={view.icon} size={19} color={selected ? colors.text : colors.muted} />
              <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{view.label}</Text>
              {selected ? <View style={styles.tabActiveDot} /> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionTitleRow}>
        <View>
          <Text style={styles.sectionTitle}>{selectedViewMeta.label}</Text>
          <Text style={styles.sectionMeta}>
            {selectedView === 'blocked' ? `${blockedUsers.length}명` : `${posts.length}개`}
          </Text>
        </View>
        {loading ? <ActivityIndicator size="small" color={colors.text} /> : null}
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {showInitialLoading && supportsGrid ? (
        <GridSkeleton itemWidth={gridItemSize} imageRatio={1} dense />
      ) : null}

      {showInitialLoading && selectedView === 'blocked' ? (
        <View style={styles.blockedList}>
          {[0, 1, 2].map((item) => (
            <View key={item} style={styles.blockedRow}>
              <View style={styles.blockedAvatarSkeleton} />
              <View style={styles.blockedCopy}>
                <View style={styles.blockedLineLarge} />
                <View style={styles.blockedLineSmall} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {loadedCurrentView && selectedView === 'hidden' && posts.length > 0 ? (
        <View style={styles.hiddenList}>
          {posts.map((post) => {
            const mediaUri = mediaPreviewUriByPostId[post.id] ?? null;
            const imageUri = mediaUri && !brokenPostIds[post.id] ? mediaUri : null;
            const isUnhiding = unhidingPostId === post.id;

            return (
              <View key={post.id} style={styles.hiddenRow}>
                <Pressable
                  style={({ pressed }) => [styles.hiddenPressable, getPressedStyle(pressed)]}
                  onPress={() => router.push(`/post/${post.id}`)}
                  disabled={isUnhiding}
                >
                  {imageUri ? (
                    <Image source={{ uri: imageUri }} style={styles.hiddenImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.hiddenImage}>
                      <Ionicons name="images-outline" size={20} color={colors.textSoft} />
                    </View>
                  )}
                  <View style={styles.hiddenCopy}>
                    <Text style={styles.hiddenTitle} numberOfLines={2}>
                      {getPostTitle(post)}
                    </Text>
                    <Text style={styles.hiddenMeta} numberOfLines={1}>
                      {post.like_count}개 좋아요
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.unblockButton, isUnhiding && styles.unblockButtonDisabled]}
                  onPress={() => void handleUnhidePost(post.id)}
                  disabled={isUnhiding}
                >
                  {isUnhiding ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.unblockText}>해제</Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {loadedCurrentView && supportsGrid && selectedView !== 'hidden' && posts.length > 0 ? (
        <View style={styles.grid}>
          {posts.map((post) => {
            const mediaUri = mediaPreviewUriByPostId[post.id] ?? null;
            const imageUri = mediaUri && !brokenPostIds[post.id] ? mediaUri : null;

            return (
              <Pressable
                key={post.id}
                style={({ pressed }) => [styles.gridItem, { width: gridItemSize, height: gridItemSize }, getPressedStyle(pressed)]}
                onPress={() => router.push(`/post/${post.id}`)}
              >
                {imageUri ? (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.gridImage}
                    resizeMode="cover"
                    onError={() => setBrokenPostIds((current) => ({ ...current, [post.id]: true }))}
                  />
                ) : (
                  <View style={styles.gridFallback}>
                    <Ionicons name="images-outline" size={22} color={colors.textSoft} />
                    <Text style={styles.gridFallbackTitle} numberOfLines={2}>{getPostTitle(post)}</Text>
                  </View>
                )}
                <View style={[styles.gridOverlay, post.liked_by_me && styles.gridOverlayActive]}>
                  <Ionicons name={post.liked_by_me ? 'heart' : 'heart-outline'} size={12} color="#fff" />
                  <Text style={styles.gridOverlayText}>{post.like_count}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {loadedCurrentView && selectedView === 'blocked' && blockedUsers.length > 0 ? (
        <View style={styles.blockedList}>
          {blockedUsers.map((blockedUser) => {
            const disabled = unblockingUserId === blockedUser.blocked_user_id;

            return (
              <View key={blockedUser.blocked_user_id} style={styles.blockedRow}>
                <View style={styles.blockedAvatar}>
                  <Ionicons name="person-outline" size={18} color={colors.text} />
                </View>
                <View style={styles.blockedCopy}>
                  <Text style={styles.blockedName}>차단한 사용자</Text>
                  <Text style={styles.blockedMeta} numberOfLines={1}>
                    차단 중
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.unblockButton, disabled && styles.unblockButtonDisabled]}
                  onPress={() => void handleUnblockUser(blockedUser.blocked_user_id)}
                  disabled={disabled}
                >
                  {disabled ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.unblockText}>해제</Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {!showInitialLoading && !error && loadedCurrentView && ((selectedView === 'blocked' && blockedUsers.length === 0) || (supportsGrid && posts.length === 0)) ? (
        <EmptyState title={emptyCopy.title} subtitle={emptyCopy.subtitle} icon={emptyCopy.icon} />
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.lg,
  },
  headerCard: {
    marginBottom: spacing.md,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: 1.4,
    ...fontStyles.bold,
    color: colors.accent,
  },
  title: {
    marginTop: 8,
    fontSize: 25,
    lineHeight: 31,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    marginBottom: spacing.lg,
  },
  tabItem: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    position: 'relative',
  },
  tabItemActive: {
    backgroundColor: colors.surfaceSoft,
  },
  tabActiveDot: {
    position: 'absolute',
    bottom: 6,
    width: 16,
    height: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.muted,
  },
  tabLabelActive: {
    color: colors.text,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionMeta: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
  },
  gridItem: {
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
    position: 'relative',
  },
  gridImage: {
    width: '100%',
    height: '100%',
  },
  gridFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    backgroundColor: colors.surfaceSoft,
  },
  gridFallbackTitle: {
    marginTop: 6,
    fontSize: 10,
    lineHeight: 14,
    ...fontStyles.bold,
    color: colors.textSoft,
    textAlign: 'center',
  },
  gridOverlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  gridOverlayActive: {
    backgroundColor: 'rgba(220, 38, 38, 0.78)',
  },
  gridOverlayText: {
    fontSize: 10,
    lineHeight: 13,
    ...fontStyles.bold,
    color: '#fff',
  },
  blockedList: {
    gap: 10,
  },
  blockedRow: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  blockedAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockedAvatarSkeleton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.line,
  },
  blockedCopy: {
    flex: 1,
    minWidth: 0,
  },
  blockedName: {
    fontSize: 14,
    lineHeight: 19,
    ...fontStyles.bold,
    color: colors.text,
  },
  blockedMeta: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  blockedLineLarge: {
    width: '42%',
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
  },
  blockedLineSmall: {
    marginTop: 8,
    width: '74%',
    height: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
  },
  unblockButton: {
    minWidth: 58,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  unblockButtonDisabled: {
    opacity: 0.58,
  },
  unblockText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: '#fff',
  },
  hiddenList: {
    gap: 10,
  },
  hiddenRow: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  hiddenPressable: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hiddenImage: {
    width: 58,
    height: 58,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  hiddenCopy: {
    flex: 1,
    minWidth: 0,
  },
  hiddenTitle: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  hiddenMeta: {
    marginTop: 4,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
});
