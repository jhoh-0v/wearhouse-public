import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { PostActionSheet, type PostActionItem } from '../../src/components/PostActionSheet';
import { ScreenScrollView } from '../../src/components/screen';
import {
  EmptyState,
  ErrorBanner,
  FloatingActionButton,
  ImageFallback,
  ScreenHeader,
  SearchField,
  SkeletonBlock,
  getPressedStyle,
} from '../../src/components/ui';
import {
  blockUser,
  bookmarkPost,
  deletePost,
  getPosts,
  getPublicUserProfile,
  hidePost,
  likePost,
  reportPost,
  resolveBackendMediaUrl,
  unbookmarkPost,
  unhidePost,
  unlikePost,
} from '../../src/services/api';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl } from '../../src/services/media-url';
import type { Post, PublicUserProfile } from '../../src/services/types';
import { useCommunityFeed } from '../../src/state/community-feed-context';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useFeedbackToast } from '../../src/state/feedback-toast-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

const sortOptions = [
  { id: 'latest', label: '최신' },
  { id: 'popular', label: '인기' },
] as const;

function formatCreatedAt(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
  });
}

function getAuthorName(
  post: Post,
  currentUser?: { id: string; display_name: string } | null,
  authorProfilesByUserId: Record<string, PublicUserProfile> = {}
) {
  if (post.author_user_id === currentUser?.id) {
    return currentUser.display_name;
  }

  return authorProfilesByUserId[post.author_user_id]?.display_name ?? '상대방';
}

function getAuthorProfileImage(
  post: Post,
  currentUser?: { id: string; profile_image_url?: string | null } | null,
  authorProfilesByUserId: Record<string, PublicUserProfile> = {}
) {
  const profileImageUrl =
    post.author_user_id === currentUser?.id
      ? currentUser.profile_image_url
      : authorProfilesByUserId[post.author_user_id]?.profile_image_url;

  return profileImageUrl ? resolveBackendMediaUrl(profileImageUrl) : null;
}

export default function CommunityScreen() {
  const router = useRouter();
  const layout = useResponsiveLayout();
  const { accessToken, isAuthenticated, user } = useSession();
  const { commentCounts, setCommentCount } = useCommunityFeed();
  const { showConfirmation } = useConfirmationDialog();
  const { showToast } = useFeedbackToast();
  const [posts, setPosts] = useState<Post[]>([]);
  const [mediaPreviewUriByPostId, setMediaPreviewUriByPostId] = useState<Record<string, string>>({});
  const [brokenMediaPreviewPostIds, setBrokenMediaPreviewPostIds] = useState<Record<string, boolean>>({});
  const [authorProfilesByUserId, setAuthorProfilesByUserId] = useState<Record<string, PublicUserProfile>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSort, setSelectedSort] = useState<(typeof sortOptions)[number]['id']>('latest');
  const [searchOpen, setSearchOpen] = useState(false);
  const [likePendingByPostId, setLikePendingByPostId] = useState<Record<string, boolean>>({});
  const [bookmarkPendingByPostId, setBookmarkPendingByPostId] = useState<Record<string, boolean>>({});
  const [hiddenPostIds, setHiddenPostIds] = useState<Record<string, boolean>>({});
  const [hidePendingByPostId, setHidePendingByPostId] = useState<Record<string, boolean>>({});
  const [actionPost, setActionPost] = useState<Post | null>(null);

  const openPostDetail = useCallback(
    (postId: string) => {
      router.push(`/post/${postId}`);
    },
    [router]
  );

  const loadPosts = useCallback(async () => {
    if (!accessToken) {
      setPosts([]);
      setMediaPreviewUriByPostId({});
      setBrokenMediaPreviewPostIds({});
      setAuthorProfilesByUserId({});
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await getPosts(accessToken, {
        page: 1,
        page_size: 20,
        visibility: 'public',
        status: 'active',
        sort: selectedSort,
      });

      setPosts(response.items);
      response.items.forEach((post) => setCommentCount(post.id, post.comment_count ?? 0));

      const uniqueAuthorIds = Array.from(new Set(response.items.map((post) => post.author_user_id)));
      const [mediaResults, authorProfileResults] = await Promise.all([
        Promise.all(
          response.items.map(async (post) => {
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
        ),
        Promise.all(
          uniqueAuthorIds.map(async (authorUserId) => {
            if (authorUserId === user?.id) {
              return null;
            }

            try {
              const authorProfile = await getPublicUserProfile(accessToken, authorUserId);
              return [authorUserId, authorProfile.data] as const;
            } catch {
              return null;
            }
          })
        ),
      ]);

      setMediaPreviewUriByPostId(
        Object.fromEntries(mediaResults.filter((result): result is readonly [string, string] => result !== null))
      );
      setBrokenMediaPreviewPostIds({});
      setAuthorProfilesByUserId(
        Object.fromEntries(
          authorProfileResults.filter((result): result is readonly [string, PublicUserProfile] => result !== null)
        )
      );
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '게시글을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedSort, setCommentCount, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadPosts();
    }, [loadPosts])
  );

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (actionPost) {
          setActionPost(null);
          return true;
        }

        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
          return true;
        }

        return false;
      });

      return () => backHandler.remove();
    }, [actionPost, searchOpen])
  );

  const handleToggleLike = useCallback(
    async (post: Post) => {
      if (!accessToken || likePendingByPostId[post.id]) {
        return;
      }

      setLikePendingByPostId((current) => ({ ...current, [post.id]: true }));
      setError(null);

      const optimisticPost: Post = {
        ...post,
        liked_by_me: !post.liked_by_me,
        like_count: Math.max(post.like_count + (post.liked_by_me ? -1 : 1), 0),
      };
      setPosts((current) => current.map((item) => (item.id === post.id ? optimisticPost : item)));

      try {
        const response = post.liked_by_me
          ? await unlikePost(accessToken, post.id)
          : await likePost(accessToken, post.id);
        setPosts((current) =>
          current.map((item) =>
            item.id === post.id
              ? { ...item, like_count: response.data.like_count, liked_by_me: response.data.liked_by_me }
              : item
          )
        );
      } catch (nextError) {
        setPosts((current) => current.map((item) => (item.id === post.id ? post : item)));
        setError(getApiErrorMessage(nextError, '좋아요가 반영되지 않았어요.'));
      } finally {
        setLikePendingByPostId((current) => {
          const next = { ...current };
          delete next[post.id];
          return next;
        });
      }
    },
    [accessToken, likePendingByPostId]
  );

  const handleToggleBookmark = useCallback(
    async (post: Post) => {
      if (!accessToken || bookmarkPendingByPostId[post.id]) {
        return;
      }

      setBookmarkPendingByPostId((current) => ({ ...current, [post.id]: true }));
      setError(null);

      const optimisticPost: Post = {
        ...post,
        bookmarked_by_me: !post.bookmarked_by_me,
        bookmark_count: Math.max(post.bookmark_count + (post.bookmarked_by_me ? -1 : 1), 0),
      };
      setPosts((current) => current.map((item) => (item.id === post.id ? optimisticPost : item)));

      try {
        const response = post.bookmarked_by_me
          ? await unbookmarkPost(accessToken, post.id)
          : await bookmarkPost(accessToken, post.id);
        setPosts((current) =>
          current.map((item) =>
            item.id === post.id
              ? {
                  ...item,
                  bookmark_count: response.data.bookmark_count,
                  bookmarked_by_me: response.data.bookmarked_by_me,
                }
              : item
          )
        );
      } catch (nextError) {
        setPosts((current) => current.map((item) => (item.id === post.id ? post : item)));
        setError(getApiErrorMessage(nextError, '저장이 반영되지 않았어요.'));
      } finally {
        setBookmarkPendingByPostId((current) => {
          const next = { ...current };
          delete next[post.id];
          return next;
        });
      }
    },
    [accessToken, bookmarkPendingByPostId]
  );

  const handleDeleteOwnPost = useCallback(
    async (post: Post) => {
      if (!accessToken) {
        return;
      }

      const confirmed = await showConfirmation({
        title: '게시글을 삭제할까요?',
        body: '삭제한 게시글은 커뮤니티에서 보이지 않아요.',
        confirmLabel: '삭제',
        destructive: true,
        icon: 'trash-outline',
      });

      if (!confirmed) {
        return;
      }

      try {
        await deletePost(accessToken, post.id);
        setPosts((current) => current.filter((item) => item.id !== post.id));
      } catch (nextError) {
        setError(getApiErrorMessage(nextError, '게시글을 삭제하지 못했어요.'));
      }
    },
    [accessToken, showConfirmation]
  );

  const handleHidePost = useCallback(
    async (post: Post) => {
      if (!accessToken || hidePendingByPostId[post.id]) {
        return;
      }

      setHidePendingByPostId((current) => ({ ...current, [post.id]: true }));
      setHiddenPostIds((current) => ({ ...current, [post.id]: true }));
      setError(null);

      try {
        await hidePost(accessToken, post.id);
      } catch (nextError) {
        setHiddenPostIds((current) => {
          const next = { ...current };
          delete next[post.id];
          return next;
        });
        setError(getApiErrorMessage(nextError, '게시글을 숨기지 못했어요.'));
      } finally {
        setHidePendingByPostId((current) => {
          const next = { ...current };
          delete next[post.id];
          return next;
        });
      }
    },
    [accessToken, hidePendingByPostId]
  );

  const handleUnhidePost = useCallback(
    async (postId: string) => {
      if (!accessToken || hidePendingByPostId[postId]) {
        return;
      }

      setHidePendingByPostId((current) => ({ ...current, [postId]: true }));
      setHiddenPostIds((current) => {
        const next = { ...current };
        delete next[postId];
        return next;
      });
      setError(null);

      try {
        await unhidePost(accessToken, postId);
      } catch (nextError) {
        setHiddenPostIds((current) => ({ ...current, [postId]: true }));
        setError(getApiErrorMessage(nextError, '숨기기를 취소하지 못했어요.'));
      } finally {
        setHidePendingByPostId((current) => {
          const next = { ...current };
          delete next[postId];
          return next;
        });
      }
    },
    [accessToken, hidePendingByPostId]
  );

  const handleBlockPostAuthor = useCallback(
    async (post: Post) => {
      if (!accessToken) {
        return;
      }

      const confirmed = await showConfirmation({
        title: '이 사용자를 차단할까요?',
        body: '이 사용자의 게시글이 내 커뮤니티 피드에서 숨겨져요.',
        confirmLabel: '차단',
        destructive: true,
        icon: 'ban-outline',
      });

      if (!confirmed) {
        return;
      }

      try {
        await blockUser(accessToken, post.author_user_id);
        setPosts((current) => current.filter((item) => item.author_user_id !== post.author_user_id));
      } catch (nextError) {
        setError(getApiErrorMessage(nextError, '사용자를 차단하지 못했어요.'));
      }
    },
    [accessToken, showConfirmation]
  );

  const handleReportPost = useCallback(
    async (post: Post) => {
      if (!accessToken) {
        return;
      }

      const confirmed = await showConfirmation({
        title: '게시글을 신고할까요?',
        body: '신고가 접수돼요. 게시글은 검토 후 처리돼요.',
        confirmLabel: '신고',
        destructive: true,
        icon: 'flag-outline',
      });

      if (!confirmed) {
        return;
      }

      try {
        await reportPost(accessToken, post.id, { reason: 'other' });
        showToast({ title: '신고 접수', body: '검토 후 처리할게요.', tone: 'success' });
      } catch (nextError) {
        setError(getApiErrorMessage(nextError, '신고가 접수되지 않았어요.'));
      }
    },
    [accessToken, showConfirmation, showToast]
  );

  const actionSheetActions = useMemo<PostActionItem[]>(() => {
    if (!actionPost) {
      return [];
    }

    if (actionPost.author_user_id === user?.id) {
      return [
        {
          id: 'edit',
          label: '수정',
          icon: 'create-outline',
          onPress: () =>
            router.push({
              pathname: '/post/[id]',
              params: { id: actionPost.id, edit: '1' },
            }),
        },
        {
          id: 'delete',
          label: '삭제',
          description: '내 피드와 커뮤니티에서 보이지 않게 돼요.',
          icon: 'trash-outline',
          destructive: true,
          onPress: () => handleDeleteOwnPost(actionPost),
        },
      ];
    }

    return [
      {
        id: 'save',
        label: actionPost.bookmarked_by_me ? '저장 취소' : '저장',
        description: actionPost.bookmarked_by_me ? '저장한 글에서 제외돼요.' : '저장한 글에 모아둘게요.',
        icon: actionPost.bookmarked_by_me ? 'bookmark' : 'bookmark-outline',
        onPress: () => void handleToggleBookmark(actionPost),
      },
      ...(actionPost.clothing_item_ids?.length
        ? [
            {
              id: 'recommend',
              label: '이 스타일로 추천받기',
              icon: 'sparkles-outline',
              onPress: () =>
                router.push({
                  pathname: '/recommend',
                  params: { sourcePostId: actionPost.id },
                }),
            },
          ]
        : []),
      {
        id: 'profile',
        label: '프로필 보기',
        icon: 'person-circle-outline',
        onPress: () =>
          router.push({
            pathname: '/users/[id]',
            params: { id: actionPost.author_user_id },
          }),
      },
      {
        id: 'hide',
        label: '숨기기',
        description: '내 커뮤니티 피드에서만 사라져요.',
        icon: 'eye-off-outline',
        onPress: () => void handleHidePost(actionPost),
      },
      {
        id: 'block',
        label: '사용자 차단',
        description: '이 사용자의 게시글을 더 이상 보지 않아요.',
        icon: 'ban-outline',
        destructive: true,
        onPress: () => handleBlockPostAuthor(actionPost),
      },
      {
        id: 'report',
        label: '신고',
        description: '신고가 접수돼요. 게시글은 검토 후 처리돼요.',
        icon: 'flag-outline',
        destructive: true,
        onPress: () => handleReportPost(actionPost),
      },
    ];
  }, [
    actionPost,
    handleBlockPostAuthor,
    handleDeleteOwnPost,
    handleHidePost,
    handleReportPost,
    handleToggleBookmark,
    router,
    user?.id,
  ]);

  const filteredPosts = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return posts
      .filter((post) => {
        return (
          normalizedQuery.length === 0 ||
          `${post.content} ${post.hashtags.join(' ')}`.toLowerCase().includes(normalizedQuery)
        );
      })
      .sort((left, right) => {
        if (selectedSort === 'latest') {
          return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
        }

        return right.like_count - left.like_count;
      });
  }, [posts, searchQuery, selectedSort]);
  const visiblePosts = useMemo(
    () => filteredPosts.filter((post) => !hiddenPostIds[post.id]),
    [filteredPosts, hiddenPostIds]
  );
  const hasActiveSearch = searchQuery.trim().length > 0;
  const hasActiveFeedRefinement = hasActiveSearch || selectedSort !== 'latest';
  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    posts.forEach((post) => {
      if (new Date(post.created_at).getTime() < oneWeekAgo) {
        return;
      }

      post.hashtags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
    });

    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5)
      .map(([tag]) => tag);
  }, [posts]);
  const latestPostLabel = visiblePosts[0]?.hashtags[0] ? `#${visiblePosts[0].hashtags[0]}` : '새로운 룩';
  const emptyCopy = useMemo(() => {
    if (hasActiveSearch) {
      return {
        title: '검색 결과가 없어요',
        subtitle: '검색어를 줄이거나 다른 태그로 찾아요.',
      };
    }

    return {
      title: '아직 올라온 스타일이 없어요',
      subtitle: '첫 스타일을 공유해 보세요.',
    };
  }, [hasActiveSearch]);

  const clearFeedRefinements = useCallback(() => {
    setSearchQuery('');
    setSearchOpen(false);
    setSelectedSort('latest');
  }, []);

  return (
    <View style={styles.root}>
    <ScreenScrollView
      contentContainerStyle={styles.cardScrollContent}
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadPosts()}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
      <ScreenHeader
        title="커뮤니티"
        subtitle="오늘 올라온 스타일을 둘러보고 저장해요."
        eyebrow="STYLE FEED"
        action={(
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? '검색 닫기' : '검색 열기'}
            style={({ pressed }) => [styles.headerIconButton, getPressedStyle(pressed)]}
            onPress={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setSearchQuery('');
                return;
              }

              setSearchOpen(true);
            }}
          >
            <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={19} color={colors.text} />
          </Pressable>
        )}
      />

      <View style={styles.feedHero}>
        <View style={styles.feedHeroCopy}>
          <Text style={styles.feedHeroEyebrow}>NOW</Text>
          <Text style={styles.feedHeroTitle}>새로 올라온 스타일</Text>
          <Text style={styles.feedHeroSubtitle}>
            {visiblePosts.length}개의 스타일 · {latestPostLabel}
          </Text>
        </View>
        <View style={styles.feedHeroMark}>
          <Ionicons name="images-outline" size={18} color="#fff" />
        </View>
      </View>

      {trendingTags.length > 0 ? (
        <View style={styles.trendingTagSection}>
          <Text style={styles.trendingTagCaption}>최근 1주일 동안 많이 언급된 태그</Text>
          <View style={styles.trendingTagRail}>
            {trendingTags.map((tag) => (
              <Pressable
                key={tag}
                style={({ pressed }) => [styles.trendingTagChip, getPressedStyle(pressed)]}
                onPress={() => {
                  setSearchQuery(tag);
                  setSearchOpen(true);
                }}
              >
                <Text style={styles.trendingTagText}>#{tag}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {!isAuthenticated ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>로그인이 필요해요</Text>
          <Text style={styles.noticeText}>로그인 후 스타일을 올리고 저장해요.</Text>
        </View>
      ) : null}

      {searchOpen ? (
        <View style={styles.searchCard}>
          <SearchField
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="내용, 태그 검색"
            clearAccessibilityLabel="커뮤니티 검색어 지우기"
          />
        </View>
      ) : null}

      <View style={styles.feedControls}>
        <View style={styles.sortRow}>
          {sortOptions.map((option) => {
            const selected = option.id === selectedSort;

            return (
              <Pressable
                key={option.id}
                style={({ pressed }) => [styles.sortChip, selected && styles.sortChipActive, getPressedStyle(pressed)]}
                onPress={() => setSelectedSort(option.id)}
              >
                <Text style={[styles.sortChipText, selected && styles.sortChipTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {hasActiveFeedRefinement ? (
        <View style={styles.feedRefinementCard}>
          <View style={styles.feedRefinementCopy}>
            <Text style={styles.feedRefinementTitle}>{visiblePosts.length.toLocaleString('ko-KR')}개 스타일</Text>
            <Text style={styles.feedRefinementText} numberOfLines={1}>
              {[
                hasActiveSearch ? `"${searchQuery.trim()}"` : null,
                selectedSort === 'popular' ? '인기순' : null,
              ].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="커뮤니티 검색과 정렬 초기화"
            style={({ pressed }) => [styles.feedRefinementClearButton, getPressedStyle(pressed)]}
            onPress={clearFeedRefinements}
          >
            <Text style={styles.feedRefinementClearText}>전체 보기</Text>
          </Pressable>
        </View>
      ) : null}

      {loading && posts.length === 0 ? (
        <View style={styles.feedSkeletonList}>
          {[0, 1, 2].map((item) => (
            <View key={item} style={styles.feedSkeletonCard}>
              <View style={styles.feedSkeletonHeader}>
                <SkeletonBlock width={38} height={38} radius={19} />
                <View style={styles.feedSkeletonCopy}>
                  <SkeletonBlock width="44%" height={12} radius={6} />
                  <SkeletonBlock width="28%" height={10} radius={5} style={styles.feedSkeletonLine} />
                </View>
              </View>
              <SkeletonBlock height={layout.width * 1.05} radius={0} />
              <View style={styles.feedSkeletonBody}>
                <SkeletonBlock width="72%" height={12} radius={6} />
                <SkeletonBlock width="92%" height={11} radius={6} style={styles.feedSkeletonLine} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {filteredPosts.map((post, index) => {
        if (hiddenPostIds[post.id]) {
          return (
            <View key={post.id} style={[styles.undoBanner, index === filteredPosts.length - 1 && styles.lastCard]}>
              <Text style={styles.undoBannerText}>게시글을 숨겼어요.</Text>
              <Pressable onPress={() => void handleUnhidePost(post.id)} hitSlop={8}>
                <Text style={styles.undoBannerAction}>되돌리기</Text>
              </Pressable>
            </View>
          );
        }

        const previewImageUri = mediaPreviewUriByPostId[post.id] ?? null;
        const previewImageSourceUri =
          previewImageUri && !brokenMediaPreviewPostIds[post.id] ? previewImageUri : null;
        const authorName = getAuthorName(post, user, authorProfilesByUserId);
        const authorProfileImageUri = getAuthorProfileImage(post, user, authorProfilesByUserId);
        const isLastPost = index === filteredPosts.length - 1;
        return (
          <View key={post.id} style={[styles.card, isLastPost && styles.lastCard]}>
            <View style={styles.cardHeader}>
              <Pressable
                style={({ pressed }) => [styles.authorRow, getPressedStyle(pressed)]}
                onPress={() =>
                  post.author_user_id === user?.id
                    ? router.push('/profile' as never)
                    : router.push({ pathname: '/users/[id]', params: { id: post.author_user_id } })
                }
              >
                <View style={styles.avatar}>
                  {authorProfileImageUri ? (
                    <Image source={{ uri: authorProfileImageUri }} style={styles.avatarImage} resizeMode="cover" />
                  ) : (
                    <Text style={styles.avatarText}>{authorName.slice(0, 1)}</Text>
                  )}
                </View>
                <View style={styles.authorCopy}>
                  <Text style={styles.authorName}>{authorName}</Text>
                  <Text style={styles.authorMeta}>{formatCreatedAt(post.created_at)}</Text>
                </View>
              </Pressable>
              <Pressable style={({ pressed }) => getPressedStyle(pressed)} onPress={() => setActionPost(post)} hitSlop={8}>
                <Ionicons name="ellipsis-horizontal" size={21} color={colors.text} />
              </Pressable>
            </View>

            <Pressable style={({ pressed }) => [styles.previewWrap, getPressedStyle(pressed)]} onPress={() => openPostDetail(post.id)}>
              {previewImageSourceUri ? (
                <Image
                  source={{ uri: previewImageSourceUri }}
                  style={styles.coverImage}
                  resizeMode="cover"
                  onError={() =>
                    setBrokenMediaPreviewPostIds((current) => ({ ...current, [post.id]: true }))
                  }
                />
              ) : (
                <ImageFallback
                  label="스타일 사진 준비 중"
                  icon="images-outline"
                  tone="post"
                  style={styles.coverFallback}
                />
              )}
              {post.hashtags.length > 0 ? (
                <View style={styles.previewTagOverlay}>
                  <Text style={styles.previewTagText}>#{post.hashtags[0]}</Text>
                </View>
              ) : null}
            </Pressable>

            <View style={styles.body}>
              <View style={styles.actionRow}>
                <View style={styles.actionGroup}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={post.liked_by_me ? '좋아요 취소' : '좋아요'}
                    disabled={Boolean(likePendingByPostId[post.id])}
                    onPress={() => void handleToggleLike(post)}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.countAction,
                      post.liked_by_me && styles.countActionActive,
                      getPressedStyle(pressed, Boolean(likePendingByPostId[post.id])),
                    ]}
                  >
                    <Ionicons
                      name={post.liked_by_me ? 'heart' : 'heart-outline'}
                      size={22}
                      color={post.liked_by_me ? colors.danger : colors.text}
                    />
                    <Text style={styles.actionCountText}>{post.like_count}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="댓글 보기"
                    onPress={() => openPostDetail(post.id)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.countAction, getPressedStyle(pressed)]}
                  >
                    <Ionicons name="chatbubble-outline" size={21} color={colors.text} />
                    <Text style={styles.actionCountText}>{commentCounts[post.id] ?? post.comment_count ?? 0}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={post.bookmarked_by_me ? '저장 취소' : '저장'}
                    disabled={Boolean(bookmarkPendingByPostId[post.id])}
                    onPress={() => void handleToggleBookmark(post)}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.countAction,
                      post.bookmarked_by_me && styles.countActionActive,
                      getPressedStyle(pressed, Boolean(bookmarkPendingByPostId[post.id])),
                    ]}
                  >
                    <Ionicons
                      name={post.bookmarked_by_me ? 'bookmark' : 'bookmark-outline'}
                      size={21}
                      color={post.bookmarked_by_me ? colors.accent : colors.text}
                    />
                    <Text style={styles.actionCountText}>{post.bookmark_count ?? 0}</Text>
                  </Pressable>
                </View>
              </View>

              {post.hashtags.length > 0 ? (
                <View style={styles.tagRow}>
                  {post.hashtags.map((tag) => (
                    <Pressable
                      key={tag}
                      style={({ pressed }) => [styles.tagChip, getPressedStyle(pressed)]}
                      onPress={() => {
                        setSearchQuery(tag);
                        setSearchOpen(true);
                      }}
                    >
                      <Text style={styles.tagChipText}>#{tag}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Text style={styles.postContent} numberOfLines={3}>
                <Text style={styles.postAuthorInline}>{authorName} </Text>
                {post.content}
              </Text>

            </View>
          </View>
        );
      })}

      {!loading && !error && filteredPosts.length === 0 ? (
        <EmptyState
          title={emptyCopy.title}
          subtitle={emptyCopy.subtitle}
          icon="images-outline"
          actionLabel={hasActiveFeedRefinement ? '전체 보기' : '글쓰기'}
          onAction={hasActiveFeedRefinement ? clearFeedRefinements : () => router.push('/post-create')}
        />
      ) : null}

      <PostActionSheet
        visible={Boolean(actionPost)}
        title={actionPost?.author_user_id === user?.id ? '게시글 관리' : '게시글 메뉴'}
        subtitle={actionPost ? getAuthorName(actionPost, user, authorProfilesByUserId) : undefined}
        actions={actionSheetActions}
        onClose={() => setActionPost(null)}
      />
    </ScreenScrollView>
    <FloatingActionButton
      accessibilityLabel="커뮤니티 글쓰기"
      icon="create-outline"
      onPress={() => router.push('/post-create')}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cardScrollContent: { paddingBottom: 72 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
    gap: 12,
  },
  headerCopy: { flex: 1, paddingRight: 8 },
  logo: { ...fontStyles.bold, fontSize: 24, color: colors.text },
  headerSubtitle: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  headerButton: {
    minHeight: 42,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonText: { ...fontStyles.bold, fontSize: 13, color: '#fff' },
  headerIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedHero: {
    marginBottom: 8,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  feedHeroCopy: {
    flex: 1,
    minWidth: 0,
  },
  feedHeroEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.8,
    ...fontStyles.bold,
    color: 'rgba(255,255,255,0.66)',
  },
  feedHeroTitle: {
    marginTop: 2,
    fontSize: 16,
    lineHeight: 21,
    ...fontStyles.bold,
    color: '#fff',
  },
  feedHeroSubtitle: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.72)',
  },
  feedHeroMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendingTagSection: {
    gap: 6,
    marginBottom: spacing.sm,
  },
  trendingTagCaption: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  trendingTagRail: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  trendingTagChip: {
    minHeight: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendingTagText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.lg,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { ...fontStyles.regular, marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  searchCard: {
    marginBottom: spacing.sm,
  },
  feedControls: {
    marginBottom: spacing.sm,
  },
  sortRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  sortChip: {
    minHeight: 30,
    minWidth: 54,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  sortChipActive: {
    backgroundColor: colors.primarySoft,
  },
  sortChipText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.muted,
  },
  sortChipTextActive: {
    color: colors.text,
  },
  feedRefinementCard: {
    minHeight: 48,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  feedRefinementCopy: {
    flex: 1,
    minWidth: 0,
  },
  feedRefinementTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  feedRefinementText: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  feedRefinementClearButton: {
    minHeight: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  feedRefinementClearText: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: '#fff',
  },
  feedSkeletonList: {
    gap: spacing.md,
  },
  feedSkeletonCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    ...shadows.soft,
  },
  feedSkeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: spacing.lg,
  },
  feedSkeletonCopy: {
    flex: 1,
    gap: 6,
  },
  feedSkeletonBody: {
    padding: spacing.lg,
  },
  feedSkeletonLine: {
    marginTop: 8,
  },
  undoBanner: {
    minHeight: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  undoBannerText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  undoBannerAction: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.accent,
  },
  errorText: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.danger },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    ...shadows.soft,
  },
  lastCard: { marginBottom: 0 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  avatarImage: { width: '100%', height: '100%' },
  authorCopy: { flex: 1 },
  authorName: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  authorMeta: { ...fontStyles.regular, marginTop: 2, fontSize: 11, color: colors.muted },
  previewWrap: {
    position: 'relative',
    backgroundColor: colors.surfaceSoft,
  },
  coverImage: { width: '100%', aspectRatio: 0.8, backgroundColor: colors.primarySoft },
  coverFallback: {
    width: '100%',
    aspectRatio: 0.8,
  },
  previewTagOverlay: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  previewTagText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: '#fff',
  },
  body: { paddingHorizontal: spacing.lg, paddingVertical: 11, gap: 8 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actionGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countAction: {
    minWidth: 48,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
  },
  countActionActive: {
    backgroundColor: colors.primarySoft,
  },
  actionCountText: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.accentSoft,
  },
  tagChipText: { ...fontStyles.bold, fontSize: 12, color: colors.accent },
  postContent: { ...fontStyles.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  postAuthorInline: { ...fontStyles.bold },
});
