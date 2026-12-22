import { authenticatedApiRequest } from "./authenticated";

export type PostVisibility = "public" | "private";
export type PostStatus = "active" | "archived" | "deleted";

export interface PaginationData {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationData;
}

export interface DataResponse<T> {
  data: T;
}

export interface CanonicalPost {
  id: string;
  author_user_id: string;
  title: string | null;
  content: string;
  outfit_id: string | null;
  clothing_item_ids: string[] | null;
  media_asset_ids: string[] | null;
  visibility: PostVisibility;
  created_at: string;
  updated_at: string;
  status: PostStatus;
}

export interface CanonicalComment {
  id: string;
  post_id: string;
  user_id: string;
  content_text: string;
  created_at: string;
}

export interface CreatePostRequest {
  title: string | null;
  content: string;
  outfit_id: string | null;
  clothing_item_ids: string[] | null;
  media_asset_ids: string[] | null;
  visibility: PostVisibility;
}

export interface CreateCommentRequest {
  content_text: string;
}

export async function listPosts(params?: {
  page?: number;
  page_size?: number;
  visibility?: PostVisibility;
  author_user_id?: string;
  status?: PostStatus;
}) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  if (params?.visibility) {
    searchParams.set("visibility", params.visibility);
  }

  if (params?.author_user_id) {
    searchParams.set("author_user_id", params.author_user_id);
  }

  if (params?.status) {
    searchParams.set("status", params.status);
  }

  const query = searchParams.toString();
  return authenticatedApiRequest<PaginatedResponse<CanonicalPost>>(
    `/posts${query ? `?${query}` : ""}`,
  );
}

export async function getPost(postId: string) {
  return authenticatedApiRequest<DataResponse<CanonicalPost>>(`/posts/${postId}`);
}

export async function createPost(request: CreatePostRequest) {
  return authenticatedApiRequest<DataResponse<CanonicalPost>>("/posts", {
    method: "POST",
    body: request,
  });
}

export async function listComments(
  postId: string,
  params?: {
    page?: number;
    page_size?: number;
  },
) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  const query = searchParams.toString();
  return authenticatedApiRequest<PaginatedResponse<CanonicalComment>>(
    `/posts/${postId}/comments${query ? `?${query}` : ""}`,
  );
}

export async function createComment(postId: string, request: CreateCommentRequest) {
  return authenticatedApiRequest<DataResponse<CanonicalComment>>(
    `/posts/${postId}/comments`,
    {
      method: "POST",
      body: request,
    },
  );
}
