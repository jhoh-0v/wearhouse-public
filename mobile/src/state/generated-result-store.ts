import type {
  ClothingItem,
  MarketplaceItem,
  MediaAsset,
  Recommendation,
} from '../services/types';

export type RecommendationResultSnapshot = {
  recommendation: Recommendation;
  closetItems: ClothingItem[];
  imageUriByItemId: Record<string, string>;
  sourceMarketplaceItem: MarketplaceItem | null;
  sourceMarketplaceImageUri: string | null;
  tryOnPreviewCacheKey?: string | null;
};

export type VirtualTryOnResultSnapshot = {
  previewAsset: MediaAsset;
  clothingItemIds: string[];
  sourceOutfitId: string | null;
  marketplaceItemId: string | null;
};

let recommendationResultSnapshot: RecommendationResultSnapshot | null = null;
let virtualTryOnResultSnapshot: VirtualTryOnResultSnapshot | null = null;

export function setRecommendationResultSnapshot(snapshot: RecommendationResultSnapshot) {
  recommendationResultSnapshot = snapshot;
}

export function getRecommendationResultSnapshot() {
  return recommendationResultSnapshot;
}

export function setVirtualTryOnResultSnapshot(snapshot: VirtualTryOnResultSnapshot) {
  virtualTryOnResultSnapshot = snapshot;
}

export function getVirtualTryOnResultSnapshot() {
  return virtualTryOnResultSnapshot;
}
