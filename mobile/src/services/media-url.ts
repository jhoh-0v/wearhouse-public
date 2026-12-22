import { getMediaAsset, resolveBackendMediaUrl } from './api';

const S3_MEDIA_ASSET_ID_PATTERN =
  /^s3:\/\/[^/]+\/.*\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.[a-z0-9]+(?:\?.*)?$/i;

const renderableMediaUrlCache = new Map<string, Promise<string | null>>();
const mediaAssetRenderableUrlCache = new Map<string, Promise<string | null>>();

export function extractMediaAssetIdFromStorageUrl(value: string | null | undefined) {
  const match = value?.trim().match(S3_MEDIA_ASSET_ID_PATTERN);
  return match?.[1] ?? null;
}

export async function resolveRenderableMediaUrl(
  accessToken: string,
  value: string | null | undefined
) {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return null;
  }

  const cachedUrl = renderableMediaUrlCache.get(trimmedValue);

  if (cachedUrl) {
    return cachedUrl;
  }

  const resolvePromise = resolveRenderableMediaUrlUncached(accessToken, trimmedValue).catch((error) => {
    renderableMediaUrlCache.delete(trimmedValue);
    throw error;
  });

  renderableMediaUrlCache.set(trimmedValue, resolvePromise);
  return resolvePromise;
}

async function resolveRenderableMediaUrlUncached(accessToken: string, trimmedValue: string) {
  if (!trimmedValue.startsWith('s3://')) {
    return resolveBackendMediaUrl(trimmedValue);
  }

  const mediaAssetId = extractMediaAssetIdFromStorageUrl(trimmedValue);

  if (!mediaAssetId) {
    return null;
  }

  return resolveMediaAssetRenderableUrl(accessToken, mediaAssetId);
}

export async function resolveMediaAssetRenderableUrl(accessToken: string, mediaAssetId: string) {
  const cachedUrl = mediaAssetRenderableUrlCache.get(mediaAssetId);

  if (cachedUrl) {
    return cachedUrl;
  }

  const resolvePromise = getMediaAsset(accessToken, mediaAssetId)
    .then((mediaAsset) => resolveBackendMediaUrl(mediaAsset.data.storage_url))
    .catch((error) => {
      mediaAssetRenderableUrlCache.delete(mediaAssetId);
      throw error;
    });

  mediaAssetRenderableUrlCache.set(mediaAssetId, resolvePromise);
  return resolvePromise;
}

export function primeRenderableMediaUrlCache(value: string | null | undefined, renderableUrl: string | null | undefined) {
  const trimmedValue = value?.trim();

  if (!trimmedValue || !renderableUrl) {
    return;
  }

  renderableMediaUrlCache.set(trimmedValue, Promise.resolve(renderableUrl));
  const mediaAssetId = extractMediaAssetIdFromStorageUrl(trimmedValue);

  if (mediaAssetId) {
    mediaAssetRenderableUrlCache.set(mediaAssetId, Promise.resolve(renderableUrl));
  }
}
