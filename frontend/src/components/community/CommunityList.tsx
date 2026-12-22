import { useEffect, useMemo, useState } from "react";
import { MessageCircle, MoreVertical, Plus } from "lucide-react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { CanonicalUser } from "../../api/auth";
import { CanonicalPost, listComments, listPosts } from "../../api/community";
import { getMediaAsset } from "../../api/media";
import { getErrorMessage, resolveBackendAssetUrl } from "../../api/http";

interface CommunityListProps {
  currentUser: CanonicalUser;
  onNavigate: (page: string, payload?: { postId: string }) => void;
}

interface PostViewModel {
  post: CanonicalPost;
  commentCount: number;
  resolvedImageUrls: string[];
  unavailableMediaIds: string[];
}

interface AuthorDisplayModel {
  displayName: string;
  initials: string;
  profileImageUrl: string | null;
}

export default function CommunityList({
  currentUser,
  onNavigate,
}: CommunityListProps) {
  const [posts, setPosts] = useState<CanonicalPost[]>([]);
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [mediaUrls, setMediaUrls] = useState<Record<string, string[]>>({});
  const [unavailableMediaIds, setUnavailableMediaIds] = useState<
    Record<string, string[]>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadPosts() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await listPosts({
          page: 1,
          page_size: 20,
          status: "active",
        });

        if (!isCancelled) {
          setPosts(response.items);
        }
      } catch (error) {
        if (!isCancelled) {
          setErrorMessage(getErrorMessage(error));
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadPosts();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function loadDerivedData() {
      if (posts.length === 0) {
        setCommentCounts({});
        setMediaUrls({});
        setUnavailableMediaIds({});
        return;
      }

      const commentEntries = await Promise.all(
        posts.map(async (post) => {
          try {
            const response = await listComments(post.id, {
              page: 1,
              page_size: 1,
            });
            return [post.id, response.pagination.total_items] as const;
          } catch {
            return [post.id, 0] as const;
          }
        }),
      );

      const mediaEntries = await Promise.all(
        posts.map(async (post) => {
          const postMediaIds = post.media_asset_ids ?? [];

          if (postMediaIds.length === 0) {
            return [post.id, { urls: [], unavailableIds: [] }] as const;
          }

          const results = await Promise.allSettled(
            postMediaIds.map((mediaAssetId) => getMediaAsset(mediaAssetId)),
          );

          const urls: string[] = [];
          const unavailableIds: string[] = [];

          results.forEach((result, index) => {
            if (
              result.status === "fulfilled" &&
              result.value.data.status === "active"
            ) {
              urls.push(result.value.data.storage_url);
            } else {
              unavailableIds.push(postMediaIds[index]);
            }
          });

          return [post.id, { urls, unavailableIds }] as const;
        }),
      );

      if (isCancelled) {
        return;
      }

      setCommentCounts(Object.fromEntries(commentEntries));
      setMediaUrls(
        Object.fromEntries(mediaEntries.map(([postId, media]) => [postId, media.urls])),
      );
      setUnavailableMediaIds(
        Object.fromEntries(
          mediaEntries.map(([postId, media]) => [postId, media.unavailableIds]),
        ),
      );
    }

    void loadDerivedData();

    return () => {
      isCancelled = true;
    };
  }, [posts]);

  const viewModels = useMemo<PostViewModel[]>(
    () =>
      posts.map((post) => ({
        post,
        commentCount: commentCounts[post.id] ?? 0,
        resolvedImageUrls: mediaUrls[post.id] ?? [],
        unavailableMediaIds: unavailableMediaIds[post.id] ?? [],
      })),
    [commentCounts, mediaUrls, posts, unavailableMediaIds],
  );

  return (
    <div className="pb-8">
      <div className="p-4 sticky top-16 bg-white border-b border-gray-200">
        <div className="w-full p-3 rounded-lg border border-gray-200 bg-gray-50 text-gray-500 text-sm">
          Canonical community feed. Search and reactions remain out of scope.
        </div>
      </div>

      <div className="p-4 space-y-2.5">
        {isLoading ? (
          <Card className="p-4">
            <p className="text-sm text-gray-500">Loading community posts...</p>
          </Card>
        ) : errorMessage ? (
          <Card className="p-4 border-red-200 bg-red-50">
            <p className="text-sm text-red-700">{errorMessage}</p>
          </Card>
        ) : viewModels.length === 0 ? (
          <Card className="p-4">
            <p className="text-sm text-gray-500">
              No visible community posts were returned by the backend.
            </p>
          </Card>
        ) : (
          viewModels.map(
            ({ post, commentCount, resolvedImageUrls, unavailableMediaIds }) => (
              <PostCard
                key={post.id}
                currentUser={currentUser}
                post={post}
                commentCount={commentCount}
                resolvedImageUrls={resolvedImageUrls}
                unavailableMediaIds={unavailableMediaIds}
                onNavigate={onNavigate}
              />
            ),
          )
        )}
      </div>

      <button
        onClick={() => onNavigate("post-create")}
        className="fixed bottom-24 right-4 w-14 h-14 rounded-full shadow-lg flex items-center justify-center"
        style={{ backgroundColor: "#4A90E2" }}
      >
        <Plus className="w-6 h-6 text-white" />
      </button>
    </div>
  );
}

function PostCard({
  currentUser,
  post,
  commentCount,
  resolvedImageUrls,
  unavailableMediaIds,
  onNavigate,
}: {
  currentUser: CanonicalUser;
  post: CanonicalPost;
  commentCount: number;
  resolvedImageUrls: string[];
  unavailableMediaIds: string[];
  onNavigate: (page: string, payload?: { postId: string }) => void;
}) {
  const author = getAuthorDisplayModel(post, currentUser);

  return (
    <Card className="p-3">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <AuthorAvatar author={author} sizeClassName="w-8 h-8" />
          <div>
            <p className="text-sm font-semibold">{author.displayName}</p>
            <p className="text-xs text-gray-500">
              {formatTimestamp(post.created_at)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded text-xs"
            style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
          >
            {post.visibility}
          </span>
          <MoreVertical className="w-4 h-4 text-gray-400" />
        </div>
      </div>

      {post.title && (
        <p className="mb-1 text-sm font-semibold leading-snug">{post.title}</p>
      )}

      <p className="mb-2 text-sm leading-snug whitespace-pre-line">{post.content}</p>

      {(resolvedImageUrls.length > 0 || unavailableMediaIds.length > 0) && (
        <div className="mb-2 grid grid-cols-2 gap-1.5">
          {resolvedImageUrls.map((imageUrl, index) => (
            <img
              key={`${post.id}-image-${index}`}
              src={imageUrl}
              alt={`Post media ${index + 1}`}
              className="aspect-square rounded-lg object-cover bg-gray-100"
            />
          ))}
          {unavailableMediaIds.map((mediaAssetId) => (
            <div
              key={mediaAssetId}
              className="aspect-square rounded-lg border border-dashed border-gray-200 bg-gray-50 p-3 text-xs text-gray-500 flex items-end"
            >
              Media {getShortIdentifier(mediaAssetId)}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-2">
        {buildPostChips(post).map((chip) => (
          <span
            key={chip}
            className="px-2 py-0.5 rounded text-xs"
            style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
          >
            {chip}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between pt-1.5 border-t border-gray-100">
        <button
          className="flex items-center gap-1.5 text-gray-600 hover:text-blue-500 transition-colors"
          onClick={() =>
            onNavigate("post-detail", {
              postId: post.id,
            })
          }
          aria-label={`${commentCount} comments`}
        >
          <MessageCircle className="w-4 h-4" />
          <span className="text-sm font-medium">Comments {commentCount}</span>
        </button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            onNavigate("post-detail", {
              postId: post.id,
            })
          }
        >
          View Details
        </Button>
      </div>
    </Card>
  );
}

function AuthorAvatar({
  author,
  sizeClassName,
}: {
  author: AuthorDisplayModel;
  sizeClassName: string;
}) {
  if (author.profileImageUrl) {
    return (
      <img
        src={author.profileImageUrl}
        alt={`${author.displayName} profile`}
        className={`${sizeClassName} rounded-full object-cover bg-gray-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClassName} rounded-full bg-gray-200 flex items-center justify-center`}
    >
      <span className="text-xs text-gray-600">{author.initials}</span>
    </div>
  );
}

function getAuthorDisplayModel(
  post: CanonicalPost,
  currentUser: CanonicalUser,
): AuthorDisplayModel {
  if (post.author_user_id === currentUser.id) {
    return {
      displayName: currentUser.display_name,
      initials: getInitials(currentUser.display_name),
      profileImageUrl: resolveBackendAssetUrl(currentUser.profile_image_url),
    };
  }

  return {
    displayName: `User ${getShortIdentifier(post.author_user_id)}`,
    initials: getShortIdentifier(post.author_user_id).slice(0, 2),
    profileImageUrl: null,
  };
}

function getInitials(value: string) {
  const normalized = value.trim();

  if (!normalized) {
    return "U";
  }

  return normalized.slice(0, 2);
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function buildPostChips(post: CanonicalPost) {
  const chips: string[] = [];

  if (post.outfit_id) {
    chips.push(`Outfit ${getShortIdentifier(post.outfit_id)}`);
  }

  (post.clothing_item_ids ?? []).forEach((clothingItemId) => {
    chips.push(`Item ${getShortIdentifier(clothingItemId)}`);
  });

  if (post.status !== "active") {
    chips.push(post.status);
  }

  return chips;
}
