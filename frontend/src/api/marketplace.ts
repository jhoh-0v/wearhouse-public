import { DataResponse, PaginatedResponse } from "./community";
import { authenticatedApiRequest } from "./authenticated";

export type MarketplaceCondition = "new" | "like_new" | "good" | "fair" | "worn";
export type MarketplaceStatus =
  | "draft"
  | "active"
  | "reserved"
  | "sold"
  | "removed";

export interface MarketplaceItem {
  id: string;
  seller_user_id: string;
  clothing_item_id: string;
  title: string;
  description: string | null;
  price: number;
  currency: string;
  condition: MarketplaceCondition;
  status: MarketplaceStatus;
  created_at: string;
  updated_at: string;
}

export interface CreateMarketplaceItemRequest {
  clothing_item_id: string;
  title: string;
  description: string | null;
  price: number;
  currency: string;
  condition: MarketplaceCondition;
}

export interface UpdateMarketplaceItemRequest {
  title?: string;
  description?: string;
  price?: number;
  condition?: MarketplaceCondition;
  status?: MarketplaceStatus;
}

export interface DeleteMarketplaceItemResponse {
  deleted: boolean;
  id: string;
}

export async function listMarketplaceItems(params?: {
  page?: number;
  page_size?: number;
  status?: MarketplaceStatus;
  seller_user_id?: string;
  condition?: MarketplaceCondition;
}) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  if (params?.status) {
    searchParams.set("status", params.status);
  }

  if (params?.seller_user_id) {
    searchParams.set("seller_user_id", params.seller_user_id);
  }

  if (params?.condition) {
    searchParams.set("condition", params.condition);
  }

  const query = searchParams.toString();

  return authenticatedApiRequest<PaginatedResponse<MarketplaceItem>>(
    `/marketplace/items${query ? `?${query}` : ""}`,
  );
}

export async function getMarketplaceItem(marketplaceItemId: string) {
  return authenticatedApiRequest<DataResponse<MarketplaceItem>>(
    `/marketplace/items/${marketplaceItemId}`,
  );
}

export async function createMarketplaceItem(request: CreateMarketplaceItemRequest) {
  return authenticatedApiRequest<DataResponse<MarketplaceItem>>("/marketplace/items", {
    method: "POST",
    body: request,
  });
}

export async function updateMarketplaceItem(
  marketplaceItemId: string,
  request: UpdateMarketplaceItemRequest,
) {
  return authenticatedApiRequest<DataResponse<MarketplaceItem>>(
    `/marketplace/items/${marketplaceItemId}`,
    {
      method: "PATCH",
      body: request,
    },
  );
}

export async function deleteMarketplaceItem(marketplaceItemId: string) {
  return authenticatedApiRequest<DataResponse<DeleteMarketplaceItemResponse>>(
    `/marketplace/items/${marketplaceItemId}`,
    {
      method: "DELETE",
    },
  );
}
