import type { MediaAsset, VirtualTryOnPreviewRequest } from './types';

type PreviewCacheStatus = 'pending' | 'ready' | 'failed';

type PreviewCacheEntry = {
  status: PreviewCacheStatus;
  mediaAsset: MediaAsset | null;
  promise: Promise<MediaAsset> | null;
  updatedAt: number;
};

type PreviewCacheKeyInput = {
  userId?: string | null;
  clothingItemIds?: string[] | null;
  marketplaceItemId?: string | null;
  sourceOutfitId?: string | null;
};

const PREVIEW_CACHE_VERSION = 'v1';
const previewCache = new Map<string, PreviewCacheEntry>();

function normalizeId(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized || null;
}

function normalizeItemIds(values: string[] | null | undefined) {
  return Array.from(new Set((values ?? []).map((value) => value.trim()).filter(Boolean)));
}

export function buildVirtualTryOnPreviewRequest(
  input: PreviewCacheKeyInput
): VirtualTryOnPreviewRequest | null {
  const clothingItemIds = normalizeItemIds(input.clothingItemIds);
  const marketplaceItemId = normalizeId(input.marketplaceItemId);
  const sourceOutfitId = normalizeId(input.sourceOutfitId);

  if (clothingItemIds.length === 0 && !marketplaceItemId) {
    return null;
  }

  return {
    clothing_item_ids: clothingItemIds.length > 0 ? clothingItemIds : undefined,
    marketplace_item_id: marketplaceItemId,
    source_outfit_id: sourceOutfitId,
  };
}

export function buildVirtualTryOnPreviewCacheKey(input: PreviewCacheKeyInput) {
  const request = buildVirtualTryOnPreviewRequest(input);

  if (!request) {
    return null;
  }

  const cacheItemIds = [...(request.clothing_item_ids ?? [])].sort();

  return [
    PREVIEW_CACHE_VERSION,
    input.userId ?? 'anonymous',
    `items:${cacheItemIds.join(',')}`,
    `marketplace:${request.marketplace_item_id ?? ''}`,
    `outfit:${request.source_outfit_id ?? ''}`,
  ].join('|');
}

export function getVirtualTryOnPreviewCacheEntry(cacheKey: string | null | undefined) {
  return cacheKey ? previewCache.get(cacheKey) ?? null : null;
}

export function createCachedVirtualTryOnPreview(
  cacheKey: string,
  createPreview: () => Promise<MediaAsset>
) {
  const existingEntry = previewCache.get(cacheKey);

  if (existingEntry?.status === 'ready' && existingEntry.mediaAsset) {
    return Promise.resolve(existingEntry.mediaAsset);
  }

  if (existingEntry?.status === 'pending' && existingEntry.promise) {
    return existingEntry.promise;
  }

  const previewPromise = createPreview()
    .then((mediaAsset) => {
      previewCache.set(cacheKey, {
        status: 'ready',
        mediaAsset,
        promise: null,
        updatedAt: Date.now(),
      });
      return mediaAsset;
    })
    .catch((error) => {
      previewCache.set(cacheKey, {
        status: 'failed',
        mediaAsset: null,
        promise: null,
        updatedAt: Date.now(),
      });
      throw error;
    });

  previewCache.set(cacheKey, {
    status: 'pending',
    mediaAsset: null,
    promise: previewPromise,
    updatedAt: Date.now(),
  });

  return previewPromise;
}
