import { DataResponse, PaginatedResponse } from "./community";
import { authenticatedApiRequest } from "./authenticated";

export interface CanonicalOutfit {
  id: string;
  user_id: string;
  name: string | null;
  description: string | null;
  clothing_item_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface CreateOutfitRequest {
  name: string | null;
  description: string | null;
  clothing_item_ids: string[];
}

export async function listOutfits(params?: {
  page?: number;
  page_size?: number;
}) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  const query = searchParams.toString();
  return authenticatedApiRequest<PaginatedResponse<CanonicalOutfit>>(
    `/outfits${query ? `?${query}` : ""}`,
  );
}

export async function createOutfit(request: CreateOutfitRequest) {
  return authenticatedApiRequest<DataResponse<CanonicalOutfit>>("/outfits", {
    method: "POST",
    body: request,
  });
}
