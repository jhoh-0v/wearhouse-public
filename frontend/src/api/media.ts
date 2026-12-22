import {
  authenticatedApiRequest,
  authenticatedFormDataRequest,
} from "./authenticated";
import { DataResponse } from "./community";

export interface MediaAsset {
  id: string;
  owner_user_id: string;
  media_type: "image";
  storage_url: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  created_at: string;
  status: "active" | "processing" | "deleted" | "failed";
}

export async function uploadImageMedia(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("media_type", "image");

  return authenticatedFormDataRequest<DataResponse<MediaAsset>>("/media/upload", {
    formData,
  });
}

export async function getMediaAsset(mediaAssetId: string) {
  return authenticatedApiRequest<DataResponse<MediaAsset>>(`/media/${mediaAssetId}`);
}
