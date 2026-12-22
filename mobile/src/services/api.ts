import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type {
  ApiErrorPayload,
  ChatRoom,
  ClothingItem,
  Comment,
  CreateChatRoomRequest,
  CreateClothingItemRequest,
  CreateCommentRequest,
  CreateMarketplaceItemRequest,
  CreateMessageRequest,
  CancelPaymentRequest,
  CancelPaymentResponseData,
  CreateOutfitRequest,
  CreatePaymentOrderRequest,
  CreatePaymentOrderResponseData,
  CreatePostRequest,
  CreatePostReportRequest,
  DataResponse,
  DeleteResponseData,
  DeleteClothingItemResponse,
  DeleteMarketplaceItemResponse,
  DeleteUserResponseData,
  FeedbackType,
  LoginResponseData,
  MarketplaceItem,
  MediaListParams,
  Message,
  MediaAsset,
  Order,
  Outfit,
  PaginatedResponse,
  PaymentPinStatusResponseData,
  Post,
  PostBookmarkResponseData,
  PostHideResponseData,
  PostLikeResponseData,
  PostReport,
  Recommendation,
  RecommendationFeedback,
  RecommendationFromPostRequest,
  RecommendationRequest,
  PublicUserProfile,
  RechargeWalletRequest,
  RechargeWalletResponseData,
  RefreshResponseData,
  SetPaymentPinRequest,
  SignupRequest,
  SignupResponseData,
  UpdateClothingItemRequest,
  UpdateCommentRequest,
  UpdateMarketplaceItemRequest,
  UpdatePostRequest,
  UpdateUserProfileRequest,
  UploadClothingItemRequest,
  UploadImageAsset,
  UploadMarketplaceItemRequest,
  UploadMediaAssetRequest,
  UserDashboard,
  UserBlockResponseData,
  UserProfile,
  VerifyPaymentRequest,
  VerifyPaymentResponseData,
  VirtualTryOnPreviewRequest,
  WalletLedgerEntry,
  WeatherCurrentResponseData,
  WeatherLocationSearchResponseData,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'UNKNOWN_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function normalizeConfiguredBaseUrl(value: string | undefined) {
  const configuredBaseUrl = value?.trim().replace(/\/+$/, '');

  if (configuredBaseUrl) {
    if (!/^https?:\/\//i.test(configuredBaseUrl)) {
      throw new Error('EXPO_PUBLIC_API_BASE_URL must be an absolute HTTP(S) URL.');
    }

    return configuredBaseUrl;
  }

  return null;
}

function resolveExpoHost() {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.manifest2 as { extra?: { expoClient?: { hostUri?: string } } } | null)?.extra
      ?.expoClient?.hostUri;

  const hostWithOptionalPort = hostUri
    ?.replace(/^[a-z]+:\/\//i, '')
    .split('/')[0]
    .split('?')[0];

  return hostWithOptionalPort?.split(':')[0]?.toLowerCase();
}

function isLocalLanHost(host: string) {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}

function isLoopbackHost(host: string) {
  return host === 'localhost' || host === '127.0.0.1' || host.startsWith('127.');
}

function resolveApiBaseUrl() {
  const configuredBaseUrl = normalizeConfiguredBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL);

  if (configuredBaseUrl) {
    return configuredBaseUrl;
  }

  const host = resolveExpoHost();

  if (host && isLocalLanHost(host)) {
    if (Platform.OS === 'android' && isLoopbackHost(host)) {
      return 'http://10.0.2.2:8080/api';
    }

    return `http://${host}:8080/api`;
  }

  if (host) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL is required when Expo is not running from localhost or the local LAN.',
    );
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8080/api';
  }

  return 'http://localhost:8080/api';
}

export const API_BASE_URL = resolveApiBaseUrl();

function appendUrlPath(baseUrl: string, path: string) {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function resolveApiOrigin() {
  return new URL(API_BASE_URL).origin;
}

function isBackendMediaPath(pathname: string) {
  return pathname.startsWith('/api/media/') || pathname.startsWith('/media/');
}

const TRANSPARENT_MEDIA_PLACEHOLDER_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

function hasUnsupportedNativeMediaScheme(value: string) {
  const schemeMatch = value.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (!schemeMatch) {
    return false;
  }

  const scheme = schemeMatch[1].toLowerCase();
  return !['http', 'https', 'file', 'data', 'content'].includes(scheme);
}

export function resolveBackendMediaUrl(value: string) {
  const trimmedValue = value.trim();

  if (hasUnsupportedNativeMediaScheme(trimmedValue)) {
    return TRANSPARENT_MEDIA_PLACEHOLDER_URI;
  }

  if (trimmedValue.startsWith('/api/')) {
    return appendUrlPath(resolveApiOrigin(), trimmedValue);
  }

  if (trimmedValue.startsWith('/media/')) {
    return appendUrlPath(API_BASE_URL, trimmedValue);
  }

  if (trimmedValue.startsWith('/')) {
    return appendUrlPath(API_BASE_URL, trimmedValue);
  }

  if (/^https?:\/\//i.test(trimmedValue)) {
    try {
      const parsedUrl = new URL(trimmedValue);
      const pathWithSuffix = `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;

      if (isBackendMediaPath(parsedUrl.pathname) && isLocalLanHost(parsedUrl.hostname)) {
        return parsedUrl.pathname.startsWith('/api/')
          ? appendUrlPath(resolveApiOrigin(), pathWithSuffix)
          : appendUrlPath(API_BASE_URL, pathWithSuffix);
      }
    } catch {
      return trimmedValue;
    }
  }

  return trimmedValue;
}

type RequestOptions = {
  accessToken?: string | null;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
};

type MultipartRequestOptions = {
  accessToken?: string | null;
  method?: 'POST';
  formData: FormData;
};

type AccessTokenRefreshHandler = (expiredAccessToken: string | null) => Promise<string | null>;
type AuthSessionFailureHandler = (errorCode: string) => void;

let accessTokenRefreshHandler: AccessTokenRefreshHandler | null = null;
let authSessionFailureHandler: AuthSessionFailureHandler | null = null;
let refreshInFlight: Promise<string | null> | null = null;
const GET_CACHE_FRESH_TTL_MS = 20_000;
const GET_CACHE_STALE_TTL_MS = 5 * 60_000;

type GetResponseCacheEntry = {
  freshUntil: number;
  staleUntil: number;
  promise: Promise<unknown> | null;
  hasData: boolean;
  data?: unknown;
};

const getResponseCache = new Map<string, GetResponseCacheEntry>();

function buildGetCacheKey(path: string, accessToken?: string | null) {
  return `${accessToken ?? 'anonymous'}:${path}`;
}

function canUseCachedGetResponse(path: string) {
  return !path.startsWith('/chat/') && path !== '/users/me/payment-pin/status';
}

export function clearApiResponseCache() {
  getResponseCache.clear();
}

async function fetchFromApi(input: RequestInfo | URL, init?: RequestInit) {
  try {
    return await fetch(input, init);
  } catch {
    throw new ApiError('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', 0, 'NETWORK_REQUEST_FAILED');
  }
}

function buildQuery(params?: Record<string, string | number | null | undefined>) {
  if (!params) {
    return '';
  }

  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') {
      return;
    }

    searchParams.set(key, String(value));
  });

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : '';
}

export function setAccessTokenRefreshHandler(handler: AccessTokenRefreshHandler | null) {
  accessTokenRefreshHandler = handler;
}

export function setAuthSessionFailureHandler(handler: AuthSessionFailureHandler | null) {
  authSessionFailureHandler = handler;
}

function isAuthSessionFailure(status: number, code: string | undefined) {
  return (
    status === 401 &&
    (code === 'AUTH_TOKEN_EXPIRED' ||
      code === 'AUTH_TOKEN_INVALID' ||
      code === 'AUTH_UNAUTHORIZED' ||
      code === 'AUTH_REFRESH_TOKEN_INVALID')
  );
}

function notifyAuthSessionFailure(status: number, code: string | undefined, accessToken?: string | null) {
  if (!accessToken || !code || !isAuthSessionFailure(status, code)) {
    return;
  }

  authSessionFailureHandler?.(code);
}

async function refreshAccessTokenOnce(expiredAccessToken: string | null) {
  if (!accessTokenRefreshHandler) {
    return null;
  }

  if (!refreshInFlight) {
    refreshInFlight = accessTokenRefreshHandler(expiredAccessToken).finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

async function requestJson<T>(
  path: string,
  options: RequestOptions = {},
  hasRetriedExpiredToken = false
): Promise<T> {
  const method = options.method ?? 'GET';
  const canUseGetCache =
    method === 'GET' &&
    options.body === undefined &&
    !hasRetriedExpiredToken &&
    canUseCachedGetResponse(path);
  const cacheKey = canUseGetCache ? buildGetCacheKey(path, options.accessToken) : null;
  const now = Date.now();

  if (!cacheKey && method !== 'GET') {
    clearApiResponseCache();
  }

  const headers = new Headers({
    Accept: 'application/json',
  });

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (options.accessToken) {
    headers.set('Authorization', `Bearer ${options.accessToken}`);
  }

  const createResponsePromise = () => fetchFromApi(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
    .then(async (response) => {
      const isJson = response.headers.get('content-type')?.includes('application/json');
      const payload = isJson ? ((await response.json()) as T | ApiErrorPayload) : null;

      if (!response.ok) {
        const errorPayload = payload as ApiErrorPayload | null;

        if (
          !hasRetriedExpiredToken &&
          options.accessToken &&
          response.status === 401 &&
          errorPayload?.error?.code === 'AUTH_TOKEN_EXPIRED'
        ) {
          const refreshedAccessToken = await refreshAccessTokenOnce(options.accessToken);

          if (refreshedAccessToken) {
            return requestJson<T>(
              path,
              {
                ...options,
                accessToken: refreshedAccessToken,
              },
              true
            );
          }
        }

        notifyAuthSessionFailure(response.status, errorPayload?.error?.code, options.accessToken);

        throw new ApiError(
          errorPayload?.error?.message ?? '요청을 처리하지 못했어요.',
          response.status,
          errorPayload?.error?.code ?? 'UNKNOWN_ERROR'
        );
      }

      return payload as T;
    })
    .then((payload) => {
      if (cacheKey) {
        const completedAt = Date.now();
        getResponseCache.set(cacheKey, {
          freshUntil: completedAt + GET_CACHE_FRESH_TTL_MS,
          staleUntil: completedAt + GET_CACHE_STALE_TTL_MS,
          promise: null,
          hasData: true,
          data: payload,
        });
      }

      return payload;
    })
    .catch((error) => {
      if (cacheKey) {
        if (error instanceof ApiError && isAuthSessionFailure(error.status, error.code)) {
          getResponseCache.delete(cacheKey);
          throw error;
        }

        const cachedResponse = getResponseCache.get(cacheKey);

        if (cachedResponse?.hasData && cachedResponse.staleUntil > Date.now()) {
          getResponseCache.set(cacheKey, {
            ...cachedResponse,
            promise: null,
          });

          return cachedResponse.data as T;
        }

        getResponseCache.delete(cacheKey);
      }

      throw error;
    });

  if (cacheKey) {
    const cachedResponse = getResponseCache.get(cacheKey);

    if (cachedResponse) {
      if (cachedResponse.freshUntil > now) {
        if (cachedResponse.promise) {
          return cachedResponse.promise as Promise<T>;
        }

        if (cachedResponse.hasData) {
          return Promise.resolve(cachedResponse.data as T);
        }
      }

      if (cachedResponse.hasData && cachedResponse.staleUntil > now) {
        if (!cachedResponse.promise) {
          const refreshPromise = createResponsePromise();
          getResponseCache.set(cacheKey, {
            ...cachedResponse,
            promise: refreshPromise,
          });
          void refreshPromise.catch(() => undefined);
        }

        return Promise.resolve(cachedResponse.data as T);
      }

      if (cachedResponse.promise) {
        return cachedResponse.promise as Promise<T>;
      }

      getResponseCache.delete(cacheKey);
    }

    const responsePromise = createResponsePromise();
    getResponseCache.set(cacheKey, {
      freshUntil: now + GET_CACHE_FRESH_TTL_MS,
      staleUntil: now + GET_CACHE_STALE_TTL_MS,
      promise: responsePromise,
      hasData: false,
    });

    return responsePromise;
  }

  return createResponsePromise();
}

function appendUploadImageAsset(formData: FormData, fieldName: string, asset: UploadImageAsset) {
  if (asset.file) {
    formData.append(fieldName, asset.file, asset.fileName);
    return;
  }

  formData.append(
    fieldName,
    {
      uri: asset.uri,
      name: asset.fileName,
      type: asset.mimeType,
    } as never
  );
}

async function requestMultipart<T>(
  path: string,
  options: MultipartRequestOptions,
  hasRetriedExpiredToken = false
): Promise<T> {
  clearApiResponseCache();

  const headers = new Headers({
    Accept: 'application/json',
  });

  if (options.accessToken) {
    headers.set('Authorization', `Bearer ${options.accessToken}`);
  }

  const response = await fetchFromApi(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'POST',
    headers,
    body: options.formData,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? ((await response.json()) as T | ApiErrorPayload) : null;

  if (!response.ok) {
    const errorPayload = payload as ApiErrorPayload | null;

    if (
      !hasRetriedExpiredToken &&
      options.accessToken &&
      response.status === 401 &&
      errorPayload?.error?.code === 'AUTH_TOKEN_EXPIRED'
    ) {
      const refreshedAccessToken = await refreshAccessTokenOnce(options.accessToken);

      if (refreshedAccessToken) {
        return requestMultipart<T>(
          path,
          {
            ...options,
            accessToken: refreshedAccessToken,
          },
          true
        );
      }
    }

    notifyAuthSessionFailure(response.status, errorPayload?.error?.code, options.accessToken);

    throw new ApiError(
      errorPayload?.error?.message ?? '요청을 처리하지 못했어요.',
      response.status,
      errorPayload?.error?.code ?? 'UNKNOWN_ERROR'
    );
  }

  return payload as T;
}

export async function login(identifier: string, password: string) {
  return requestJson<DataResponse<LoginResponseData>>('/auth/login', {
    method: 'POST',
    body: {
      identifier,
      password,
    },
  });
}

export async function signup(body: SignupRequest) {
  return requestJson<DataResponse<SignupResponseData>>('/auth/signup', {
    method: 'POST',
    body,
  });
}

export async function refreshAccessToken(refreshToken: string) {
  return requestJson<DataResponse<RefreshResponseData>>('/auth/refresh', {
    method: 'POST',
    body: {
      refresh_token: refreshToken,
    },
  });
}

export async function getAuthenticatedUser(accessToken: string) {
  return requestJson<DataResponse<UserProfile>>('/users/me', {
    accessToken,
  });
}

export async function getAuthenticatedUserDashboard(accessToken: string) {
  return requestJson<DataResponse<UserDashboard>>('/users/me/dashboard', {
    accessToken,
  });
}

export async function getPublicUserProfile(accessToken: string, userId: string) {
  return requestJson<DataResponse<PublicUserProfile>>(`/users/${userId}/public-profile`, {
    accessToken,
  });
}

export async function blockUser(accessToken: string, userId: string) {
  return requestJson<DataResponse<UserBlockResponseData>>(`/users/me/blocks/${userId}`, {
    method: 'POST',
    accessToken,
  });
}

export async function unblockUser(accessToken: string, userId: string) {
  return requestJson<DataResponse<UserBlockResponseData>>(`/users/me/blocks/${userId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function getBlockedUsers(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<UserBlockResponseData>>(
    `/users/me/blocks${buildQuery(params)}`,
    {
      accessToken,
    }
  );
}

export async function deleteAuthenticatedUser(accessToken: string) {
  return requestJson<DataResponse<DeleteUserResponseData>>('/users/me', {
    method: 'DELETE',
    accessToken,
  });
}

export async function updateAuthenticatedUser(
  accessToken: string,
  body: UpdateUserProfileRequest
) {
  return requestJson<DataResponse<UserProfile>>('/users/me', {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function uploadProfileImage(accessToken: string, file: UploadImageAsset) {
  const formData = new FormData();
  appendUploadImageAsset(formData, 'file', file);

  return requestMultipart<DataResponse<UserProfile>>('/users/me/profile-image', {
    accessToken,
    formData,
  });
}

export async function getClothingItems(
  accessToken: string,
  params?: { page?: number; page_size?: number; category?: string; season?: string }
) {
  return requestJson<PaginatedResponse<ClothingItem>>(`/closet/items${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getClothingItem(accessToken: string, clothingItemId: string) {
  return requestJson<DataResponse<ClothingItem>>(`/closet/items/${clothingItemId}`, {
    accessToken,
  });
}

export async function createClothingItem(
  accessToken: string,
  body: CreateClothingItemRequest
) {
  return requestJson<DataResponse<ClothingItem>>('/closet/items', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function uploadClothingItem(
  accessToken: string,
  body: UploadClothingItemRequest
) {
  const formData = new FormData();
  appendUploadImageAsset(formData, 'image', body.image);

  if (body.title) {
    formData.append('title', body.title);
  }

  if (body.category) {
    formData.append('category', body.category);
  }

  if (body.season) {
    formData.append('season', body.season);
  }

  return requestMultipart<DataResponse<ClothingItem>>('/closet/items/upload', {
    accessToken,
    formData,
  });
}

export async function updateClothingItem(
  accessToken: string,
  clothingItemId: string,
  body: UpdateClothingItemRequest
) {
  return requestJson<DataResponse<ClothingItem>>(`/closet/items/${clothingItemId}`, {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function deleteClothingItem(accessToken: string, clothingItemId: string) {
  return requestJson<DataResponse<DeleteClothingItemResponse>>(`/closet/items/${clothingItemId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function getOutfits(accessToken: string, params?: { page?: number; page_size?: number }) {
  return requestJson<PaginatedResponse<Outfit>>(`/outfits${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getOutfit(accessToken: string, outfitId: string) {
  return requestJson<DataResponse<Outfit>>(`/outfits/${outfitId}`, {
    accessToken,
  });
}

export async function createOutfit(accessToken: string, body: CreateOutfitRequest) {
  return requestJson<DataResponse<Outfit>>('/outfits', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function deleteOutfit(accessToken: string, outfitId: string) {
  return requestJson<DataResponse<DeleteResponseData>>(`/outfits/${outfitId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function generateRecommendation(accessToken: string, body: RecommendationRequest) {
  return requestJson<DataResponse<Recommendation>>('/recommendations/generate', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function generateRecommendationFromPost(
  accessToken: string,
  body: RecommendationFromPostRequest
) {
  return requestJson<DataResponse<Recommendation>>('/recommendations/from-post', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getRecommendations(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Recommendation>>(`/recommendations${buildQuery(params)}`, {
    accessToken,
  });
}

export async function deleteRecommendation(accessToken: string, recommendationId: string) {
  return requestJson<DataResponse<DeleteResponseData>>(`/recommendations/${recommendationId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function submitRecommendationFeedback(
  accessToken: string,
  recommendationId: string,
  feedbackType: FeedbackType
) {
  return requestJson<DataResponse<RecommendationFeedback>>(
    `/recommendations/${recommendationId}/feedback`,
    {
      method: 'POST',
      accessToken,
      body: {
        feedback_type: feedbackType,
      },
    }
  );
}

export async function getPosts(
  accessToken: string,
  params?: {
    page?: number;
    page_size?: number;
    visibility?: string;
    author_user_id?: string;
    status?: string;
    sort?: string;
  }
) {
  return requestJson<PaginatedResponse<Post>>(`/posts${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getBookmarkedPosts(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Post>>(`/posts/bookmarks${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getHiddenPosts(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Post>>(`/posts/hidden${buildQuery(params)}`, {
    accessToken,
  });
}

export async function createPost(accessToken: string, body: CreatePostRequest) {
  return requestJson<DataResponse<Post>>('/posts', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function likePost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostLikeResponseData>>(`/posts/${postId}/like`, {
    method: 'POST',
    accessToken,
  });
}

export async function unlikePost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostLikeResponseData>>(`/posts/${postId}/like`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function bookmarkPost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostBookmarkResponseData>>(`/posts/${postId}/bookmark`, {
    method: 'POST',
    accessToken,
  });
}

export async function unbookmarkPost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostBookmarkResponseData>>(`/posts/${postId}/bookmark`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function hidePost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostHideResponseData>>(`/posts/${postId}/hide`, {
    method: 'POST',
    accessToken,
  });
}

export async function unhidePost(accessToken: string, postId: string) {
  return requestJson<DataResponse<PostHideResponseData>>(`/posts/${postId}/hide`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function reportPost(
  accessToken: string,
  postId: string,
  body: CreatePostReportRequest
) {
  return requestJson<DataResponse<PostReport>>(`/posts/${postId}/report`, {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function updatePost(
  accessToken: string,
  postId: string,
  body: UpdatePostRequest
) {
  return requestJson<DataResponse<Post>>(`/posts/${postId}`, {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function deletePost(accessToken: string, postId: string) {
  return requestJson<DataResponse<DeleteResponseData>>(`/posts/${postId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function getPost(accessToken: string, postId: string) {
  return requestJson<DataResponse<Post>>(`/posts/${postId}`, {
    accessToken,
  });
}

export async function getPostComments(
  accessToken: string,
  postId: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Comment>>(`/posts/${postId}/comments${buildQuery(params)}`, {
    accessToken,
  });
}

export async function createPostComment(
  accessToken: string,
  postId: string,
  body: CreateCommentRequest
) {
  return requestJson<DataResponse<Comment>>(`/posts/${postId}/comments`, {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function updatePostComment(
  accessToken: string,
  postId: string,
  commentId: string,
  body: UpdateCommentRequest
) {
  return requestJson<DataResponse<Comment>>(`/posts/${postId}/comments/${commentId}`, {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function deletePostComment(accessToken: string, postId: string, commentId: string) {
  return requestJson<DataResponse<DeleteResponseData>>(`/posts/${postId}/comments/${commentId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function getMarketplaceItems(
  accessToken: string,
  params?: {
    page?: number;
    page_size?: number;
    status?: string;
    condition?: string;
    seller_user_id?: string;
  }
) {
  return requestJson<PaginatedResponse<MarketplaceItem>>(
    `/marketplace/items${buildQuery(params)}`,
    {
      accessToken,
    }
  );
}

export async function getMarketplaceItem(accessToken: string, marketplaceItemId: string) {
  return requestJson<DataResponse<MarketplaceItem>>(`/marketplace/items/${marketplaceItemId}`, {
    accessToken,
  });
}

export async function createMarketplaceItem(
  accessToken: string,
  body: CreateMarketplaceItemRequest
) {
  return requestJson<DataResponse<MarketplaceItem>>('/marketplace/items', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function uploadMarketplaceItem(
  accessToken: string,
  body: UploadMarketplaceItemRequest
) {
  const formData = new FormData();
  appendUploadImageAsset(formData, 'image', body.image);
  formData.append('title', body.title);
  if (body.description) {
    formData.append('description', body.description);
  }
  formData.append('price', String(body.price));
  formData.append('currency', body.currency);
  formData.append('condition', body.condition);
  if (body.category) {
    formData.append('category', body.category);
  }
  if (body.season) {
    formData.append('season', body.season);
  }

  return requestMultipart<DataResponse<MarketplaceItem>>('/marketplace/items/upload', {
    accessToken,
    formData,
  });
}

export async function updateMarketplaceItem(
  accessToken: string,
  marketplaceItemId: string,
  body: UpdateMarketplaceItemRequest
) {
  return requestJson<DataResponse<MarketplaceItem>>(`/marketplace/items/${marketplaceItemId}`, {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function deleteMarketplaceItem(accessToken: string, marketplaceItemId: string) {
  return requestJson<DataResponse<DeleteMarketplaceItemResponse>>(
    `/marketplace/items/${marketplaceItemId}`,
    {
      method: 'DELETE',
      accessToken,
    }
  );
}

export async function createPaymentOrder(
  accessToken: string,
  body: CreatePaymentOrderRequest
) {
  return requestJson<DataResponse<CreatePaymentOrderResponseData>>('/payment/orders', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function verifyPayment(accessToken: string, body: VerifyPaymentRequest) {
  return requestJson<DataResponse<VerifyPaymentResponseData>>('/payment/verify', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function cancelPayment(accessToken: string, body: CancelPaymentRequest) {
  return requestJson<DataResponse<CancelPaymentResponseData>>('/payment/cancel', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getPaymentOrders(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Order>>(`/payment/orders${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getWalletLedger(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<WalletLedgerEntry>>(
    `/payment/wallet-ledger${buildQuery(params)}`,
    {
      accessToken,
    }
  );
}

export async function rechargeWallet(accessToken: string, body: RechargeWalletRequest) {
  return requestJson<DataResponse<RechargeWalletResponseData>>('/payment/recharge', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function setPaymentPin(accessToken: string, body: SetPaymentPinRequest) {
  return requestJson<DataResponse<UserProfile>>('/users/me/payment-pin', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getPaymentPinStatus(accessToken: string) {
  return requestJson<DataResponse<PaymentPinStatusResponseData>>('/users/me/payment-pin/status', {
    accessToken,
  });
}

export async function createChatRoom(accessToken: string, body: CreateChatRoomRequest) {
  return requestJson<DataResponse<ChatRoom>>('/chat/rooms', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getChatRooms(
  accessToken: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<ChatRoom>>(`/chat/rooms${buildQuery(params)}`, {
    accessToken,
  });
}

export async function getChatRoom(accessToken: string, chatRoomId: string) {
  return requestJson<DataResponse<ChatRoom>>(`/chat/rooms/${chatRoomId}`, {
    accessToken,
  });
}

export async function deleteChatRoom(accessToken: string, chatRoomId: string) {
  return requestJson<DataResponse<DeleteResponseData>>(`/chat/rooms/${chatRoomId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export async function getChatMessages(
  accessToken: string,
  chatRoomId: string,
  params?: { page?: number; page_size?: number }
) {
  return requestJson<PaginatedResponse<Message>>(
    `/chat/rooms/${chatRoomId}/messages${buildQuery(params)}`,
    {
      accessToken,
    }
  );
}

export async function createChatMessage(
  accessToken: string,
  body: CreateMessageRequest
) {
  return requestJson<DataResponse<Message>>('/chat/messages', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getMediaAsset(accessToken: string, mediaAssetId: string) {
  return requestJson<DataResponse<MediaAsset>>(`/media/${mediaAssetId}`, {
    accessToken,
  });
}

export async function getMediaAssets(accessToken: string, params?: MediaListParams) {
  return requestJson<PaginatedResponse<MediaAsset>>(`/media${buildQuery(params)}`, {
    accessToken,
  });
}

export async function uploadMediaAsset(
  accessToken: string,
  body: UploadMediaAssetRequest
) {
  const formData = new FormData();
  appendUploadImageAsset(formData, 'file', body.file);
  formData.append('media_type', body.media_type);

  return requestMultipart<DataResponse<MediaAsset>>('/media/upload', {
    accessToken,
    formData,
  });
}

export async function createVirtualTryOnPreview(
  accessToken: string,
  body: VirtualTryOnPreviewRequest
) {
  return requestJson<DataResponse<MediaAsset>>('/virtual-tryon/previews', {
    method: 'POST',
    accessToken,
    body,
  });
}

export async function getCurrentWeather(
  accessToken: string,
  params: {
    latitude: number;
    longitude: number;
    location_label?: string | null;
  }
) {
  return requestJson<DataResponse<WeatherCurrentResponseData>>(
    `/weather/current${buildQuery(params)}`,
    {
      accessToken,
    }
  );
}

export async function searchWeatherLocations(accessToken: string, query: string) {
  return requestJson<DataResponse<WeatherLocationSearchResponseData>>(
    `/weather/locations${buildQuery({ query })}`,
    {
      accessToken,
    }
  );
}
