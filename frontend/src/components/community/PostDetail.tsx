import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, MessageCircle, MoreVertical, Send } from "lucide-react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { CanonicalUser } from "../../api/auth";
import {
  CanonicalComment,
  CanonicalPost,
  createComment,
  getPost,
  listComments,
} from "../../api/community";
import { getMediaAsset } from "../../api/media";
import { getErrorMessage, resolveBackendAssetUrl } from "../../api/http";

interface PostDetailProps {
  currentUser: CanonicalUser;
  onNavigate: (page: string) => void;
  postId: string;
}

interface AuthorDisplayModel {
  displayName: string;
  initials: string;
  profileImageUrl: string | null;
}

export default function PostDetail({
  currentUser,
  onNavigate,
  postId,
}: PostDetailProps) {
  const [post, setPost] = useState<CanonicalPost | null>(null);
  const [comments, setComments] = useState<CanonicalComment[]>([]);
  const [commentTotalCount, setCommentTotalCount] = useState(0);
  const [resolvedImageUrls, setResolvedImageUrls] = useState<string[]>([]);
  const [unavailableMediaIds, setUnavailableMediaIds] = useState<string[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadPostDetail() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const [postResponse, commentsResponse] = await Promise.all([
          getPost(postId),
          listComments(postId, {
            page: 1,
            page_size: 20,
          }),
        ]);

        const mediaAssetIds = postResponse.data.media_asset_ids ?? [];
        const mediaResults = await Promise.allSettled(
          mediaAssetIds.map((mediaAssetId) => getMediaAsset(mediaAssetId)),
        );

        if (isCancelled) {
          return;
        }

        setPost(postResponse.data);
        setComments(commentsResponse.items);
        setCommentTotalCount(commentsResponse.pagination.total_items);
        setResolvedImageUrls(
          mediaResults
            .filter(
              (
                result,
              ): result is PromiseFulfilledResult<
                Awaited<ReturnType<typeof getMediaAsset>>
              > =>
                result.status === "fulfilled" &&
                result.value.data.status === "active",
            )
            .map((result) => result.value.data.storage_url),
        );
        setUnavailableMediaIds(
          mediaResults.flatMap((result, index) =>
            result.status === "fulfilled" ? [] : [mediaAssetIds[index]],
          ),
        );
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

    void loadPostDetail();

    return () => {
      isCancelled = true;
    };
  }, [postId]);

  const postChips = useMemo(() => (post ? buildPostChips(post) : []), [post]);
  const author = useMemo(
    () => (post ? getAuthorDisplayModel(post, currentUser) : null),
    [currentUser, post],
  );

  const handleSubmitComment = async () => {
    const nextContent = newComment.trim();

    if (!nextContent) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await createComment(postId, {
        content_text: nextContent,
      });

      setComments((current) => [...current, response.data]);
      setCommentTotalCount((current) => current + 1);
      setNewComment("");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-white">
      <div className="sticky top-0 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => onNavigate("community")}>
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-semibold">Post</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-20">
        {isLoading ? (
          <div className="p-4">
            <Card className="p-4">
              <p className="text-sm text-gray-500">Loading post...</p>
            </Card>
          </div>
        ) : errorMessage ? (
          <div className="p-4">
            <Card className="p-4 border-red-200 bg-red-50">
              <p className="text-sm text-red-700">{errorMessage}</p>
            </Card>
          </div>
        ) : !post || !author ? (
          <div className="p-4">
            <Card className="p-4">
              <p className="text-sm text-gray-500">The post could not be loaded.</p>
            </Card>
          </div>
        ) : (
          <>
            <Card className="p-4 rounded-none border-x-0 border-t-0">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <AuthorAvatar author={author} sizeClassName="w-10 h-10" />
                  <div>
                    <p className="font-semibold">{author.displayName}</p>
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
                  <MoreVertical className="w-5 h-5 text-gray-400" />
                </div>
              </div>

              {post.title && (
                <p className="mb-2 text-base font-semibold leading-snug">
                  {post.title}
                </p>
              )}

              <p className="mb-3 leading-relaxed whitespace-pre-line">
                {post.content}
              </p>

              {(resolvedImageUrls.length > 0 || unavailableMediaIds.length > 0) && (
                <div className="mb-3 grid grid-cols-2 gap-2">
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

              <div className="flex flex-wrap gap-2 mb-3">
                {postChips.map((chip) => (
                  <span
                    key={chip}
                    className="px-2.5 py-1 rounded text-sm"
                    style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
                  >
                    {chip}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-gray-500 pt-3 border-t border-gray-100">
                <MessageCircle className="w-5 h-5" />
                <span>Comments {commentTotalCount}</span>
              </div>
            </Card>

            <div className="px-4 py-3">
              <h3 className="font-semibold mb-3">Comments {commentTotalCount}</h3>
              {comments.length === 0 ? (
                <Card className="p-4">
                  <p className="text-sm text-gray-500">
                    No comments have been returned for this post yet.
                  </p>
                </Card>
              ) : (
                <div className="space-y-4">
                  {comments.map((comment) => (
                    <div key={comment.id} className="flex gap-2">
                      <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
                        <span className="text-xs text-gray-600">
                          {getShortIdentifier(comment.user_id).slice(0, 2)}
                        </span>
                      </div>
                      <div className="flex-1">
                        <div className="bg-gray-50 rounded-lg px-3 py-2">
                          <p className="text-sm font-semibold mb-0.5">
                            User {getShortIdentifier(comment.user_id)}
                          </p>
                          <p className="text-sm whitespace-pre-line">
                            {comment.content_text}
                          </p>
                        </div>
                        <div className="mt-1 px-1">
                          <span className="text-xs text-gray-500">
                            {formatTimestamp(comment.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newComment}
            onChange={(event) => setNewComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleSubmitComment();
              }
            }}
            placeholder="Write a comment..."
            className="flex-1 px-4 py-2.5 rounded-full border border-gray-200 focus:outline-none focus:border-blue-500"
            disabled={isLoading || !post}
          />
          <Button
            onClick={() => void handleSubmitComment()}
            disabled={!newComment.trim() || isSubmitting || !post}
            className="w-10 h-10 rounded-full p-0 flex items-center justify-center"
            style={{ backgroundColor: "#4A90E2" }}
          >
            <Send className="w-4 h-4 text-white" />
          </Button>
        </div>
      </div>
    </div>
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
