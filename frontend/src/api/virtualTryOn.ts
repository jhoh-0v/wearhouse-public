import { DataResponse } from "./community";
import { authenticatedApiRequest } from "./authenticated";
import { MediaAsset } from "./media";

export interface CreateVirtualTryOnPreviewRequest {
  clothing_item_ids: string[];
  source_outfit_id?: string;
}

export async function createVirtualTryOnPreview(
  request: CreateVirtualTryOnPreviewRequest,
) {
  return authenticatedApiRequest<DataResponse<MediaAsset>>(
    "/virtual-tryon/previews",
    {
      method: "POST",
      body: request,
    },
  );
}
