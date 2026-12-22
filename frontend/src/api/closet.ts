import {
  DataResponse,
  PaginatedResponse,
} from "./community";
import {
  authenticatedApiRequest,
  authenticatedFormDataRequest,
} from "./authenticated";

export type ClothingCategory =
  | "top"
  | "bottom"
  | "outerwear"
  | "dress"
  | "shoes"
  | "bag"
  | "accessory";

export type ClothingSeason =
  | "spring"
  | "summer"
  | "fall"
  | "winter"
  | "all_season";

export interface ClothingItem {
  id: string;
  user_id: string;
  image_url: string;
  category: ClothingCategory;
  color: string;
  material: string | null;
  pattern: string | null;
  season: ClothingSeason;
  style_tags: string[];
  brand: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeleteClothingItemResponse {
  deleted: boolean;
  id: string;
}

export interface UpdateClothingItemRequest {
  category?: ClothingCategory;
  color?: string;
  material?: string;
  pattern?: string;
  season?: ClothingSeason;
  style_tags?: string[];
  brand?: string;
}

export async function listClothingItems(params?: {
  page?: number;
  page_size?: number;
  category?: ClothingCategory;
  season?: ClothingSeason;
}) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  if (params?.category) {
    searchParams.set("category", params.category);
  }

  if (params?.season) {
    searchParams.set("season", params.season);
  }

  const query = searchParams.toString();
  return authenticatedApiRequest<PaginatedResponse<ClothingItem>>(
    `/closet/items${query ? `?${query}` : ""}`,
  );
}

export async function getClothingItem(clothingItemId: string) {
  return authenticatedApiRequest<DataResponse<ClothingItem>>(
    `/closet/items/${clothingItemId}`,
  );
}

export async function updateClothingItem(
  clothingItemId: string,
  request: UpdateClothingItemRequest,
) {
  return authenticatedApiRequest<DataResponse<ClothingItem>>(
    `/closet/items/${clothingItemId}`,
    {
      method: "PATCH",
      body: request,
    },
  );
}

export async function deleteClothingItem(clothingItemId: string) {
  return authenticatedApiRequest<DataResponse<DeleteClothingItemResponse>>(
    `/closet/items/${clothingItemId}`,
    {
      method: "DELETE",
    },
  );
}

export async function uploadClothingItem(request: {
  image: File;
  category?: ClothingCategory;
  season?: ClothingSeason;
}) {
  const formData = new FormData();
  formData.append("image", request.image);

  if (request.category) {
    formData.append("category", request.category);
  }

  if (request.season) {
    formData.append("season", request.season);
  }

  return authenticatedFormDataRequest<DataResponse<ClothingItem>>(
    "/closet/items/upload",
    {
      formData,
    },
  );
}
