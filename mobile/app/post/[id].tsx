import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  type KeyboardEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PostActionSheet, type PostActionItem } from '../../src/components/PostActionSheet';
import { ScreenScrollView } from '../../src/components/screen';
import { BackButton, ErrorBanner, ImageFallback, SkeletonBlock, getPressedStyle } from '../../src/components/ui';
import {
  blockUser,
  bookmarkPost,
  createPostComment,
  deletePost,
  deletePostComment,
  getClothingItem,
  getPost,
  getPostComments,
  getPublicUserProfile,
  hidePost,
  likePost,
  reportPost,
  resolveBackendMediaUrl,
  unbookmarkPost,
  unlikePost,
  updatePost,
  updatePostComment,
} from '../../src/services/api';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveMediaAssetRenderableUrl, resolveRenderableMediaUrl } from '../../src/services/media-url';
import { goBackOrReplace } from '../../src/navigation/back';
import type { ClothingItem, Comment, Post, PostVisibility, PublicUserProfile } from '../../src/services/types';
import { useCommunityFeed } from '../../src/state/community-feed-context';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useFeedbackToast } from '../../src/state/feedback-toast-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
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

function getAuthorName(
  userId: string,
  currentUser?: { id: string; display_name: string } | null,
  authorProfile?: PublicUserProfile | null
) {
  if (userId === currentUser?.id) {
    return currentUser.display_name;
  }

  return authorProfile?.id === userId ? authorProfile.display_name : '상대방';
}

function getAuthorProfileImage(
  userId: string,
  currentUser?: { id: string; profile_image_url?: string | null } | null,
  authorProfile?: PublicUserProfile | null
) {
  const profileImageUrl =
    userId === currentUser?.id ? currentUser.profile_image_url : authorProfile?.profile_image_url;

  return profileImageUrl ? resolveBackendMediaUrl(profileImageUrl) : null;
}

const visibilityOptions: PostVisibility[] = ['public', 'private'];

function getVisibilityLabel(value: PostVisibility) {
  return value === 'public' ? '공개' : '비공개';
}

function getClothingCategoryLabel(category: ClothingItem['category']) {
  switch (category) {
    case 'top':
      return '상의';
    case 'bottom':
      return '하의';
    case 'outerwear':
      return '아우터';
    case 'dress':
      return '원피스';
    case 'shoes':
      return '신발';
    case 'boots':
      return '신발';
    case 'bag':
      return '가방';
    case 'accessory':
      return '액세서리';
  }
}

const COMMENT_COMPOSER_GAP = spacing.sm;

export default function PostDetailScreen() {
  const { id, edit } = useLocalSearchParams<{ id?: string | string[]; edit?: string | string[] }>();
  const postId = getParamValue(id);
  const startInEditMode = getParamValue(edit) === '1';
  const { accessToken, isAuthenticated, user } = useSession();
  const layout = useResponsiveLayout();
  const { commentCounts, incrementCommentCount, setCommentCount } = useCommunityFeed();
  const { showConfirmation, showDialog } = useConfirmationDialog();
  const { showToast } = useFeedbackToast();

  const [post, setPost] = useState<Post | null>(null);
  const [authorProfile, setAuthorProfile] = useState<PublicUserProfile | null>(null);
  const [commentProfilesByUserId, setCommentProfilesByUserId] = useState<Record<string, PublicUserProfile>>({});
  const [brokenCommentProfileImageUserIds, setBrokenCommentProfileImageUserIds] = useState<Record<string, boolean>>({});
  const [comments, setComments] = useState<Comment[]>([]);
  const [mediaImageUris, setMediaImageUris] = useState<string[]>([]);
  const [brokenMediaImageUris, setBrokenMediaImageUris] = useState<Record<string, boolean>>({});
  const [linkedClothingItems, setLinkedClothingItems] = useState<ClothingItem[]>([]);
  const [linkedClothingImageUriById, setLinkedClothingImageUriById] = useState<Record<string, string>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editVisibility, setEditVisibility] = useState<PostVisibility>('public');
  const [isEditingPost, setIsEditingPost] = useState(false);
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');
  const [savingCommentId, setSavingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [likePending, setLikePending] = useState(false);
  const [bookmarkPending, setBookmarkPending] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);

  useEffect(() => {
    if (!accessToken || !postId) {
      setPost(null);
      setAuthorProfile(null);
      setCommentProfilesByUserId({});
      setBrokenCommentProfileImageUserIds({});
      setComments([]);
      setMediaImageUris([]);
      setBrokenMediaImageUris({});
      setLinkedClothingItems([]);
      setLinkedClothingImageUriById({});
      setLoadedOnce(false);
      return;
    }

    let cancelled = false;

    const loadScreen = async () => {
      setLoading(true);
      setError(null);

      try {
        const [postResponse, commentsResponse] = await Promise.all([
          getPost(accessToken, postId),
          getPostComments(accessToken, postId, { page: 1, page_size: 50 }),
        ]);

        if (cancelled) {
          return;
        }

        const nextPost = postResponse.data;
        setPost(nextPost);
        setLoadedOnce(true);
        setAuthorProfile(null);
        setCommentProfilesByUserId({});
        setBrokenCommentProfileImageUserIds({});
        setEditContent(nextPost.content);
        setEditVisibility(nextPost.visibility);
        setIsEditingPost(startInEditMode && nextPost.author_user_id === user?.id);
        setComments(commentsResponse.items);
        setCommentCount(postId, nextPost.comment_count);
        setLinkedClothingItems([]);
        setLinkedClothingImageUriById({});

        const commentAuthorUserIds = Array.from(
          new Set(commentsResponse.items.map((comment) => comment.user_id).filter((userId) => userId !== user?.id))
        );

        if (commentAuthorUserIds.length > 0) {
          const profileResults = await Promise.allSettled(
            commentAuthorUserIds.map((userId) => getPublicUserProfile(accessToken, userId))
          );

          if (!cancelled) {
            setCommentProfilesByUserId(
              Object.fromEntries(
                profileResults
                  .filter(
                    (result): result is PromiseFulfilledResult<{ data: PublicUserProfile }> =>
                      result.status === 'fulfilled'
                  )
                  .map((result) => [result.value.data.id, result.value.data])
              )
            );
          }
        }

        if (nextPost.author_user_id !== user?.id) {
          try {
            const authorProfileResponse = await getPublicUserProfile(accessToken, nextPost.author_user_id);
            if (!cancelled) {
              setAuthorProfile(authorProfileResponse.data);
            }
          } catch {
            if (!cancelled) {
              setAuthorProfile(null);
            }
          }
        }

        if ((nextPost.media_asset_ids?.length ?? 0) > 0) {
          const mediaResults = await Promise.allSettled(
            (nextPost.media_asset_ids ?? []).map(async (mediaAssetId) => {
              return resolveMediaAssetRenderableUrl(accessToken, mediaAssetId);
            })
          );

          if (!cancelled) {
            setMediaImageUris(
              mediaResults
                .filter(
                  (result): result is PromiseFulfilledResult<string | null> => result.status === 'fulfilled'
                )
                .map((result) => result.value)
                .filter((imageUri): imageUri is string => Boolean(imageUri))
            );
            setBrokenMediaImageUris({});
          }
        } else {
          setMediaImageUris([]);
          setBrokenMediaImageUris({});
        }

        if ((nextPost.clothing_item_ids?.length ?? 0) > 0) {
          const clothingResults = await Promise.allSettled(
            (nextPost.clothing_item_ids ?? []).map((clothingItemId) => getClothingItem(accessToken, clothingItemId))
          );

          if (!cancelled) {
            const clothingItems = clothingResults
              .filter(
                (result): result is PromiseFulfilledResult<{ data: ClothingItem }> => result.status === 'fulfilled'
              )
              .map((result) => result.value.data);

            setLinkedClothingItems(clothingItems);

            const imageEntries: [string, string][] = await Promise.all(
              clothingItems.map(async (item) => [
                item.id,
                await resolveRenderableMediaUrl(accessToken, item.image_url),
              ] as [string, string])
            );

            if (!cancelled) {
              setLinkedClothingImageUriById(Object.fromEntries(imageEntries));
            }
          }
        }
      } catch (nextError) {
        if (!cancelled) {
          setLoadedOnce(true);
          setError(getApiErrorMessage(nextError, '게시글을 불러오지 못했어요.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadScreen();

    return () => {
      cancelled = true;
    };
  }, [accessToken, postId, setCommentCount, startInEditMode, user?.id]);

  const canEditPost = Boolean(post && user?.id === post.author_user_id);
  const postAuthorName = post ? getAuthorName(post.author_user_id, user, authorProfile) : '';
  const postAuthorProfileImageUri = post ? getAuthorProfileImage(post.author_user_id, user, authorProfile) : null;
  const displayedCommentCount = postId ? (commentCounts[postId] ?? post?.comment_count ?? comments.length) : comments.length;
  const getCommentAuthorProfile = (userId: string) =>
    commentProfilesByUserId[userId] ?? (userId === post?.author_user_id ? authorProfile : null);
  const getCommentAuthorName = (userId: string) => getAuthorName(userId, user, getCommentAuthorProfile(userId));
  const getCommentAuthorProfileImageUri = (userId: string) =>
    brokenCommentProfileImageUserIds[userId]
      ? null
      : getAuthorProfileImage(userId, user, getCommentAuthorProfile(userId));

  const handleOpenCommentAuthorProfile = (userId: string) => {
    if (userId === user?.id) {
      router.push('/profile' as never);
      return;
    }

    router.push({ pathname: '/users/[id]', params: { id: userId } });
  };

  const handleStartEditPost = () => {
    if (!post || !canEditPost) {
      return;
    }

    setError(null);
    setEditContent(post.content);
    setEditVisibility(post.visibility);
    setIsEditingPost(true);
  };

  const handleCancelEditPost = () => {
    if (post) {
      setEditContent(post.content);
      setEditVisibility(post.visibility);
    }

    setIsEditingPost(false);
    setError(null);
  };

  const handleBackPress = useCallback(() => {
    if (actionSheetVisible) {
      setActionSheetVisible(false);
      return true;
    }

    if (isEditingPost) {
      if (post) {
        setEditContent(post.content);
        setEditVisibility(post.visibility);
      }

      setIsEditingPost(false);
      setError(null);
      return true;
    }

    if (editingCommentId) {
      setEditingCommentId(null);
      setEditCommentDraft('');
      return true;
    }

    goBackOrReplace(router, '/community');
    return true;
  }, [actionSheetVisible, editingCommentId, isEditingPost, post]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => backHandler.remove();
  }, [handleBackPress]);

  useEffect(() => {
    const handleKeyboardFrame = (event: KeyboardEvent) => {
      const keyboardHeight = Math.max(
        0,
        event.endCoordinates.height,
        layout.height - event.endCoordinates.screenY
      );
      setKeyboardInset(keyboardHeight > 0 ? keyboardHeight + COMMENT_COMPOSER_GAP : 0);
    };

    const handleKeyboardHide = () => {
      setKeyboardInset(0);
    };

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, handleKeyboardFrame);
    const hideSubscription = Keyboard.addListener(hideEvent, handleKeyboardHide);

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [layout.height]);

  const submitDeletePost = async () => {
    if (!accessToken || !post || !canEditPost) {
      return;
    }

    setDeletingPost(true);
    setError(null);

    try {
      await deletePost(accessToken, post.id);
      goBackOrReplace(router, '/community');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '게시글을 삭제하지 못했어요.'));
    } finally {
      setDeletingPost(false);
    }
  };

  const handleDeletePost = async () => {
    if (!accessToken || !post || !canEditPost || deletingPost) {
      return;
    }

    const confirmed = await showConfirmation({
      title: '게시글을 삭제할까요?',
      body: '삭제한 게시글은 커뮤니티에서 보이지 않아요.',
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (confirmed) {
      void submitDeletePost();
    }
  };

  const handleSavePost = async () => {
    if (!accessToken || !post || !canEditPost) {
      setError('작성자만 수정할 수 있어요.');
      return;
    }

    const nextContent = editContent.trim();
    if (!nextContent) {
      setError('내용을 입력해 주세요.');
      return;
    }

    setSavingPost(true);
    setError(null);

    try {
      const response = await updatePost(accessToken, post.id, {
        content: nextContent,
        visibility: editVisibility,
      });

      setPost(response.data);
      setEditContent(response.data.content);
      setEditVisibility(response.data.visibility);
      setIsEditingPost(false);
      goBackOrReplace(router, '/community');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '게시글이 저장되지 않았어요.'));
    } finally {
      setSavingPost(false);
    }
  };

  const handleToggleLike = async () => {
    if (!accessToken || !post || likePending) {
      return;
    }

    const previousPost = post;
    const optimisticPost: Post = {
      ...post,
      liked_by_me: !post.liked_by_me,
      like_count: Math.max(post.like_count + (post.liked_by_me ? -1 : 1), 0),
    };

    setLikePending(true);
    setError(null);
    setPost(optimisticPost);
    setCommentCount(post.id, optimisticPost.comment_count);

    try {
      const response = post.liked_by_me ? await unlikePost(accessToken, post.id) : await likePost(accessToken, post.id);
      setPost((current) =>
        current ? { ...current, like_count: response.data.like_count, liked_by_me: response.data.liked_by_me } : current
      );
    } catch (nextError) {
      setPost(previousPost);
      setError(getApiErrorMessage(nextError, '좋아요가 반영되지 않았어요.'));
    } finally {
      setLikePending(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!accessToken || !post || bookmarkPending) {
      return;
    }

    const previousPost = post;
    const optimisticPost: Post = {
      ...post,
      bookmarked_by_me: !post.bookmarked_by_me,
      bookmark_count: Math.max(post.bookmark_count + (post.bookmarked_by_me ? -1 : 1), 0),
    };

    setBookmarkPending(true);
    setError(null);
    setPost(optimisticPost);

    try {
      const response = post.bookmarked_by_me
        ? await unbookmarkPost(accessToken, post.id)
        : await bookmarkPost(accessToken, post.id);
      setPost((current) =>
        current
          ? {
              ...current,
              bookmark_count: response.data.bookmark_count,
              bookmarked_by_me: response.data.bookmarked_by_me,
            }
          : current
      );
    } catch (nextError) {
      setPost(previousPost);
      setError(getApiErrorMessage(nextError, '저장이 반영되지 않았어요.'));
    } finally {
      setBookmarkPending(false);
    }
  };

  const handleBlockAuthor = async () => {
    if (!accessToken || !post || post.author_user_id === user?.id) {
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
      goBackOrReplace(router, '/community');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '사용자를 차단하지 못했어요.'));
    }
  };

  const handleReportPost = async () => {
    if (!accessToken || !post) {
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
  };

  const handleHidePost = async () => {
    if (!accessToken || !post || post.author_user_id === user?.id) {
      return;
    }

    try {
      await hidePost(accessToken, post.id);
      goBackOrReplace(router, '/community');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '게시글을 숨기지 못했어요.'));
    }
  };

  const handlePressComment = async (comment: Comment) => {
    if (comment.user_id !== user?.id) {
      return;
    }

    const result = await showDialog<'cancel' | 'edit' | 'delete'>({
      title: '댓글을 관리할까요?',
      body: '수정하거나 삭제할 수 있어요.',
      icon: 'chatbubble-ellipses-outline',
      cancelKey: 'cancel',
      actions: [
        { key: 'edit', label: '수정', tone: 'primary' },
        { key: 'delete', label: '삭제', tone: 'danger' },
        { key: 'cancel', label: '취소', tone: 'secondary', cancel: true },
      ],
    });

    if (result === 'edit') {
      setEditingCommentId(comment.id);
      setEditCommentDraft(comment.content_text);
      setError(null);
    }

    if (result === 'delete') {
      void confirmDeleteComment(comment.id);
    }
  };

  const handleSubmitComment = async () => {
    if (!accessToken || !postId) {
      setError('로그인이 필요해요.');
      return;
    }

    const nextComment = commentDraft.trim();
    if (!nextComment) {
      setError('댓글을 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await createPostComment(accessToken, postId, {
        content_text: nextComment,
      });

      setComments((current) => [...current, response.data]);
      incrementCommentCount(postId);
      setPost((current) =>
        current ? { ...current, comment_count: current.comment_count + 1 } : current
      );
      setCommentDraft('');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '댓글이 등록되지 않았어요.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveComment = async (commentId: string) => {
    if (!accessToken || !postId) {
      return;
    }

    const nextContent = editCommentDraft.trim();
    if (!nextContent) {
      setError('댓글을 입력해 주세요.');
      return;
    }

    setSavingCommentId(commentId);
    setError(null);

    try {
      const response = await updatePostComment(accessToken, postId, commentId, {
        content_text: nextContent,
      });
      setComments((current) => current.map((comment) => (comment.id === commentId ? response.data : comment)));
      setEditingCommentId(null);
      setEditCommentDraft('');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '댓글이 저장되지 않았어요.'));
    } finally {
      setSavingCommentId(null);
    }
  };

  const confirmDeleteComment = async (commentId: string) => {
    const confirmed = await showConfirmation({
      title: '댓글을 삭제할까요?',
      body: '삭제한 댓글은 다시 볼 수 없어요.',
      confirmLabel: '삭제',
      destructive: true,
      icon: 'trash-outline',
    });

    if (confirmed) {
      void handleDeleteComment(commentId);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!accessToken || !postId) {
      return;
    }

    setDeletingCommentId(commentId);
    setError(null);

    try {
      await deletePostComment(accessToken, postId, commentId);
      setComments((current) => current.filter((comment) => comment.id !== commentId));
      setCommentCount(postId, Math.max(displayedCommentCount - 1, 0));
      setPost((current) =>
        current ? { ...current, comment_count: Math.max(current.comment_count - 1, 0) } : current
      );
      if (editingCommentId === commentId) {
        setEditingCommentId(null);
        setEditCommentDraft('');
      }
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '댓글을 삭제하지 못했어요.'));
    } finally {
      setDeletingCommentId(null);
    }
  };

  const actionSheetActions: PostActionItem[] = !post
    ? []
    : post.author_user_id === user?.id
      ? [
          {
            id: 'edit',
            label: '수정',
            icon: 'create-outline',
            onPress: handleStartEditPost,
          },
          {
            id: 'delete',
            label: '삭제',
            icon: 'trash-outline',
            destructive: true,
            onPress: handleDeletePost,
          },
        ]
      : [
          {
            id: 'save',
            label: post.bookmarked_by_me ? '저장 취소' : '저장',
            icon: post.bookmarked_by_me ? 'bookmark' : 'bookmark-outline',
            onPress: () => void handleToggleBookmark(),
          },
          ...(post.clothing_item_ids?.length
            ? [
                {
                  id: 'recommend',
                  label: '이 스타일로 추천받기',
                  icon: 'sparkles-outline',
                  onPress: () =>
                    router.push({
                      pathname: '/recommend',
                      params: { sourcePostId: post.id },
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
                params: { id: post.author_user_id },
              }),
          },
          {
            id: 'hide',
            label: '숨기기',
            icon: 'eye-off-outline',
            onPress: () => void handleHidePost(),
          },
          {
            id: 'block',
            label: '사용자 차단',
            icon: 'ban-outline',
            destructive: true,
            onPress: handleBlockAuthor,
          },
          {
            id: 'report',
            label: '신고',
            icon: 'flag-outline',
            destructive: true,
            onPress: handleReportPost,
          },
        ];

  const showInitialLoading = loading && !loadedOnce && !post;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenScrollView contentContainerStyle={[styles.screenContent, { paddingBottom: 112 + keyboardInset }]}>
        <View style={styles.topBar}>
          <BackButton style={styles.backButton} onPress={handleBackPress} />
          <Text style={styles.topBarTitle}>게시글</Text>
          {post ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="게시글 메뉴"
              style={({ pressed }) => [styles.topIconButton, getPressedStyle(pressed)]}
              onPress={() => setActionSheetVisible(true)}
              hitSlop={8}
            >
              <Ionicons name="ellipsis-horizontal" size={21} color={colors.text} />
            </Pressable>
          ) : (
            <View style={styles.topIconButtonSpacer} />
          )}
        </View>

        {!isAuthenticated ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>로그인이 필요해요</Text>
            <Text style={styles.noteText}>로그인 후 게시글을 볼 수 있어요.</Text>
          </View>
        ) : null}

        {showInitialLoading ? (
          <View style={styles.detailSkeleton}>
            <View style={styles.skeletonAuthorRow}>
              <SkeletonBlock width={42} height={42} radius={21} />
              <View style={styles.skeletonAuthorCopy}>
                <SkeletonBlock width="44%" height={12} radius={6} />
                <SkeletonBlock width="26%" height={10} radius={5} style={styles.skeletonLine} />
              </View>
            </View>
            <SkeletonBlock height={360} radius={radius.lg} />
            <View style={styles.skeletonBody}>
              <SkeletonBlock width="72%" height={14} radius={7} />
              <SkeletonBlock width="94%" height={12} radius={6} style={styles.skeletonLine} />
              <SkeletonBlock width="68%" height={12} radius={6} style={styles.skeletonLine} />
            </View>
          </View>
        ) : null}

        {loading && post ? (
          <View style={styles.refreshRow}>
            <ActivityIndicator size="small" color={colors.text} />
            <Text style={styles.refreshText}>업데이트 중</Text>
          </View>
        ) : null}

        {post ? (
          <View style={styles.postSurface}>
            <View style={styles.authorRow}>
              <Pressable
                style={({ pressed }) => [styles.authorPressable, getPressedStyle(pressed)]}
                onPress={() =>
                  post.author_user_id === user?.id
                    ? router.push('/profile' as never)
                    : router.push({ pathname: '/users/[id]', params: { id: post.author_user_id } })
                }
              >
                <View style={styles.avatar}>
                  {postAuthorProfileImageUri ? (
                    <Image source={{ uri: postAuthorProfileImageUri }} style={styles.avatarImage} resizeMode="cover" />
                  ) : (
                    <Text style={styles.avatarText}>{postAuthorName.slice(0, 1)}</Text>
                  )}
                </View>
                <View style={styles.authorCopy}>
                  <Text style={styles.authorName}>{postAuthorName}</Text>
                  <Text style={styles.authorMeta}>
                    {formatDate(post.created_at)} · {getVisibilityLabel(post.visibility)}
                  </Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.mediaStack}>
              {mediaImageUris.filter((imageUri) => !brokenMediaImageUris[imageUri]).length > 0 ? (
                mediaImageUris
                  .filter((imageUri) => !brokenMediaImageUris[imageUri])
                  .map((imageUri, index) => (
                    <Image
                      key={`${imageUri}-${index}`}
                      source={{ uri: imageUri }}
                      style={styles.coverImage}
                      resizeMode="cover"
                      onError={() => setBrokenMediaImageUris((current) => ({ ...current, [imageUri]: true }))}
                    />
                  ))
              ) : (
                <ImageFallback
                  label="스타일 사진 준비 중"
                  icon="images-outline"
                  tone="post"
                  style={styles.coverFallback}
                />
              )}
            </View>

            {isEditingPost ? (
              <View style={styles.editPanel}>
                <TextInput
                  style={styles.editInput}
                  value={editContent}
                  onChangeText={setEditContent}
                  placeholder="내용을 입력해 주세요"
                  placeholderTextColor={colors.muted}
                  multiline
                  textAlignVertical="top"
                  editable={!savingPost}
                />
                <View style={styles.visibilityRow}>
                  {visibilityOptions.map((option) => (
                    <Pressable
                      key={option}
                      style={({ pressed }) => [
                        styles.visibilityChip,
                        editVisibility === option && styles.visibilityChipActive,
                        getPressedStyle(pressed, savingPost),
                      ]}
                      onPress={() => setEditVisibility(option)}
                      disabled={savingPost}
                    >
                      <Text
                        style={[
                          styles.visibilityChipText,
                          editVisibility === option && styles.visibilityChipTextActive,
                        ]}
                      >
                        {getVisibilityLabel(option)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.ownerActionRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.ownerActionButton,
                      styles.ownerActionButtonSecondary,
                      getPressedStyle(pressed, savingPost || deletingPost),
                    ]}
                    onPress={handleCancelEditPost}
                    disabled={savingPost || deletingPost}
                  >
                    <Text style={styles.ownerActionButtonSecondaryText}>취소</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.ownerActionButton,
                      savingPost && styles.ownerActionButtonDisabled,
                      getPressedStyle(pressed, savingPost || deletingPost),
                    ]}
                    onPress={() => void handleSavePost()}
                    disabled={savingPost || deletingPost}
                  >
                    {savingPost ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.ownerActionButtonText}>저장</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={post.liked_by_me ? '좋아요 취소' : '좋아요'}
                    onPress={() => void handleToggleLike()}
                    disabled={likePending}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.countAction,
                      post.liked_by_me && styles.countActionActive,
                      getPressedStyle(pressed, likePending),
                    ]}
                  >
                    <Ionicons
                      name={post.liked_by_me ? 'heart' : 'heart-outline'}
                      size={22}
                      color={post.liked_by_me ? colors.danger : colors.text}
                    />
                    <Text style={styles.actionCountText}>{post.like_count}</Text>
                  </Pressable>
                  <View style={styles.countAction}>
                    <Ionicons name="chatbubble-outline" size={21} color={colors.text} />
                    <Text style={styles.actionCountText}>{displayedCommentCount}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={post.bookmarked_by_me ? '저장 취소' : '저장'}
                    onPress={() => void handleToggleBookmark()}
                    disabled={bookmarkPending}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.countAction,
                      post.bookmarked_by_me && styles.countActionActive,
                      getPressedStyle(pressed, bookmarkPending),
                    ]}
                  >
                    <Ionicons
                      name={post.bookmarked_by_me ? 'bookmark' : 'bookmark-outline'}
                      size={21}
                      color={post.bookmarked_by_me ? colors.accent : colors.text}
                    />
                    <Text style={styles.actionCountText}>{post.bookmark_count}</Text>
                  </Pressable>
                </View>

                {post.hashtags.length > 0 ? (
                  <View style={styles.tagRow}>
                    {post.hashtags.map((tag) => (
                      <View key={tag} style={styles.tagChip}>
                        <Text style={styles.tagChipText}>#{tag}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={styles.postContent}>{post.content}</Text>
              </>
            )}

            {linkedClothingItems.length > 0 ? (
              <View style={styles.linkedClothingSection}>
                <View style={styles.linkedClothingHeader}>
                  <Ionicons name="shirt-outline" size={17} color={colors.text} />
                  <Text style={styles.linkedClothingTitle}>연결된 옷</Text>
                </View>
                <View style={styles.linkedClothingGrid}>
                  {linkedClothingItems.map((item) => (
                    <View key={item.id} style={styles.linkedClothingItem}>
                      <Image
                        source={{ uri: linkedClothingImageUriById[item.id] ?? resolveBackendMediaUrl(item.image_url) }}
                        style={styles.linkedClothingImage}
                        resizeMode="cover"
                      />
                      <View style={styles.linkedClothingCopy}>
                        <Text style={styles.linkedClothingName} numberOfLines={1}>
                          {item.title || item.brand || getClothingCategoryLabel(item.category)}
                        </Text>
                        <Text style={styles.linkedClothingMeta} numberOfLines={1}>
                          {getClothingCategoryLabel(item.category)} · {item.color}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {post ? (
          <View style={styles.commentSection}>
            <View style={styles.commentSectionHeader}>
              <Text style={styles.sectionTitle}>댓글</Text>
              <Text style={styles.commentSectionMeta}>{displayedCommentCount}개</Text>
            </View>
            {comments.map((comment) => (
              <Pressable
                key={comment.id}
                style={({ pressed }) => [
                  styles.commentRow,
                  getPressedStyle(pressed, comment.user_id !== user?.id || editingCommentId === comment.id),
                ]}
                onPress={() => handlePressComment(comment)}
                disabled={comment.user_id !== user?.id || editingCommentId === comment.id}
              >
                <Pressable
                  style={({ pressed }) => [styles.commentAvatar, getPressedStyle(pressed)]}
                  onPress={() => handleOpenCommentAuthorProfile(comment.user_id)}
                >
                  {getCommentAuthorProfileImageUri(comment.user_id) ? (
                    <Image
                      source={{ uri: getCommentAuthorProfileImageUri(comment.user_id) ?? '' }}
                      style={styles.commentAvatarImage}
                      resizeMode="cover"
                      onError={() =>
                        setBrokenCommentProfileImageUserIds((current) => ({
                          ...current,
                          [comment.user_id]: true,
                        }))
                      }
                    />
                  ) : (
                    <Text style={styles.commentAvatarText}>{getCommentAuthorName(comment.user_id).slice(0, 1)}</Text>
                  )}
                </Pressable>
                <View style={styles.commentBody}>
                  {editingCommentId === comment.id ? (
                    <View style={styles.commentEditPanel}>
                      <TextInput
                        style={styles.commentEditInput}
                        value={editCommentDraft}
                        onChangeText={setEditCommentDraft}
                        placeholder="댓글을 입력해 주세요"
                        placeholderTextColor={colors.muted}
                        multiline
                        editable={savingCommentId !== comment.id && deletingCommentId !== comment.id}
                      />
                      <View style={styles.commentEditActions}>
                        <Pressable
                          style={[styles.commentEditButton, styles.commentDeleteButton]}
                          onPress={() => void confirmDeleteComment(comment.id)}
                          disabled={savingCommentId === comment.id || deletingCommentId === comment.id}
                        >
                          {deletingCommentId === comment.id ? (
                            <ActivityIndicator color="#fff" />
                          ) : (
                            <Text style={styles.commentEditButtonText}>삭제</Text>
                          )}
                        </Pressable>
                        <Pressable
                          style={[styles.commentEditButton, styles.commentCancelButton]}
                          onPress={() => {
                            setEditingCommentId(null);
                            setEditCommentDraft('');
                          }}
                          disabled={savingCommentId === comment.id || deletingCommentId === comment.id}
                        >
                          <Text style={styles.commentCancelButtonText}>취소</Text>
                        </Pressable>
                        <Pressable
                          style={styles.commentEditButton}
                          onPress={() => void handleSaveComment(comment.id)}
                          disabled={savingCommentId === comment.id || deletingCommentId === comment.id}
                        >
                          {savingCommentId === comment.id ? (
                            <ActivityIndicator color="#fff" />
                          ) : (
                            <Text style={styles.commentEditButtonText}>저장</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <>
                      <View style={styles.commentAuthorRow}>
                        <Pressable
                          onPress={() => handleOpenCommentAuthorProfile(comment.user_id)}
                          style={({ pressed }) => [getPressedStyle(pressed)]}
                        >
                          <Text style={styles.commentAuthor}>{getCommentAuthorName(comment.user_id)}</Text>
                        </Pressable>
                        <Text style={styles.commentText}>{comment.content_text}</Text>
                      </View>
                      <Text style={styles.commentMeta}>{formatDate(comment.created_at)}</Text>
                    </>
                  )}
                </View>
              </Pressable>
            ))}

            {comments.length === 0 ? (
              <View style={styles.emptyCommentState}>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.muted} />
                <Text style={styles.emptyText}>첫 댓글을 남겨보세요.</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {error ? <ErrorBanner message={error} /> : null}
      </ScreenScrollView>

      {post && !isEditingPost ? (
        <View
          style={[
            styles.composerBar,
            {
              bottom: keyboardInset,
              paddingBottom: keyboardInset > 0 ? 0 : layout.bottomInset + spacing.sm,
            },
          ]}
        >
          <TextInput
            style={styles.commentInput}
            value={commentDraft}
            onChangeText={setCommentDraft}
            placeholder="댓글을 입력해 주세요"
            placeholderTextColor={colors.muted}
            multiline
            editable={!submitting}
          />
          <Pressable
            style={({ pressed }) => [
              styles.commentButton,
              (!commentDraft.trim() || submitting) && styles.commentButtonDisabled,
              getPressedStyle(pressed, !commentDraft.trim() || submitting),
            ]}
            onPress={() => void handleSubmitComment()}
            disabled={submitting || !commentDraft.trim()}
          >
            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.commentButtonText}>게시</Text>}
          </Pressable>
        </View>
      ) : null}

      <PostActionSheet
        visible={actionSheetVisible}
        title={canEditPost ? '게시글 관리' : '게시글 메뉴'}
        subtitle={postAuthorName || undefined}
        actions={actionSheetActions}
        onClose={() => setActionSheetVisible(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  screenContent: {
    paddingBottom: 112,
  },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  backButton: {
    marginBottom: 0,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 22,
    ...fontStyles.bold,
    color: colors.text,
  },
  topIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topIconButtonSpacer: {
    width: 44,
    height: 44,
  },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  refreshRow: {
    minHeight: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    paddingHorizontal: 12,
    marginBottom: spacing.md,
  },
  refreshText: { fontSize: 12, lineHeight: 16, color: colors.muted },
  detailSkeleton: {
    gap: spacing.md,
  },
  skeletonAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.sm,
  },
  skeletonAuthorCopy: {
    flex: 1,
  },
  skeletonLine: {
    marginTop: 8,
  },
  skeletonBody: {
    gap: 0,
    paddingHorizontal: spacing.sm,
  },
  postSurface: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  authorRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  authorPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  avatarImage: { width: '100%', height: '100%' },
  authorCopy: { flex: 1 },
  authorName: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  authorMeta: { marginTop: 2, fontSize: 11, color: colors.muted },
  mediaStack: {
    backgroundColor: colors.surfaceSoft,
  },
  coverImage: {
    width: '100%',
    aspectRatio: 0.86,
    backgroundColor: colors.primarySoft,
  },
  coverFallback: {
    width: '100%',
    aspectRatio: 0.86,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 8,
  },
  countAction: {
    minWidth: 56,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  countActionActive: {
    backgroundColor: colors.primarySoft,
  },
  actionCountText: { ...fontStyles.bold, minWidth: 10, fontSize: 13, color: colors.text },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingTop: 2,
    paddingBottom: spacing.sm,
  },
  tagChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.primarySoft,
  },
  tagChipText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  ownerActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 1,
  },
  ownerActionButton: {
    minHeight: 38,
    minWidth: 72,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
  },
  ownerActionButtonSecondary: {
    backgroundColor: colors.primarySoft,
  },
  ownerActionButtonDisabled: {
    opacity: 0.6,
  },
  ownerActionButtonText: { ...fontStyles.bold, fontSize: 13, color: '#fff' },
  ownerActionButtonSecondaryText: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  ownerIconButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPanel: {
    gap: 10,
    padding: spacing.lg,
  },
  editInput: {
    minHeight: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  visibilityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  visibilityChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  visibilityChipActive: { backgroundColor: colors.text },
  visibilityChipText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  visibilityChipTextActive: { color: '#fff' },
  postContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    fontSize: 15,
    lineHeight: 23,
    color: colors.text,
  },
  linkedClothingSection: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 10,
  },
  linkedClothingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  linkedClothingTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  linkedClothingGrid: { gap: 8 },
  linkedClothingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  linkedClothingImage: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  linkedClothingCopy: { flex: 1, minWidth: 0 },
  linkedClothingName: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  linkedClothingMeta: { marginTop: 3, fontSize: 11, color: colors.muted },
  commentSection: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  commentSectionHeader: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 16, color: colors.text },
  commentSectionMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  commentRow: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  commentAuthorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 4,
  },
  commentAvatar: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  commentAvatarImage: { width: '100%', height: '100%', borderRadius: radius.pill },
  commentAvatarText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  commentBody: { flex: 1 },
  commentText: { fontSize: 13, lineHeight: 20, color: colors.text },
  commentAuthor: { ...fontStyles.bold },
  commentMeta: { marginTop: 3, fontSize: 11, color: colors.muted },
  commentEditPanel: { gap: 8 },
  commentEditInput: {
    minHeight: 74,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  commentEditActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  commentEditButton: {
    minHeight: 34,
    minWidth: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  commentDeleteButton: { backgroundColor: colors.danger },
  commentCancelButton: { backgroundColor: colors.primarySoft },
  commentEditButtonText: { ...fontStyles.bold, fontSize: 12, color: '#fff' },
  commentCancelButtonText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  emptyCommentState: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: spacing.md,
  },
  emptyText: { fontSize: 13, color: colors.muted },
  composerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  commentInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 8,
    paddingTop: 9,
    paddingBottom: 8,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  commentButton: {
    width: 38,
    height: 38,
    minWidth: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentButtonDisabled: {
    opacity: 0.45,
  },
  commentButtonText: { ...fontStyles.bold, fontSize: 13, color: '#fff' },
});
