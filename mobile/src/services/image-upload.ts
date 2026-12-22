import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import type { Action } from 'expo-image-manipulator';
import type { UploadImageAsset } from './types';

const BACKEND_MAX_IMAGE_DIMENSION = 4000;
const CLIENT_UPLOAD_MAX_IMAGE_DIMENSION = 3900;
const FALLBACK_IMAGE_MIME_TYPE = 'image/jpeg';
const UPLOAD_IMAGE_MIME_TYPE = 'image/jpeg';

const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

export const imagePickerUploadOptions: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsMultipleSelection: false,
  allowsEditing: true,
  quality: 0.92,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

function extensionFromName(value: string | null | undefined) {
  const match = value?.toLowerCase().match(/\.([a-z0-9]+)(?:\?|#|$)/);
  return match?.[1] ?? null;
}

function resolveMimeType(asset: ImagePicker.ImagePickerAsset) {
  const normalizedMimeType = asset.mimeType?.toLowerCase();

  if (normalizedMimeType) {
    return normalizedMimeType;
  }

  const extension = extensionFromName(asset.fileName) ?? extensionFromName(asset.uri);
  return extension ? MIME_TYPE_BY_EXTENSION[extension] ?? FALLBACK_IMAGE_MIME_TYPE : FALLBACK_IMAGE_MIME_TYPE;
}

function resolveFileName(asset: ImagePicker.ImagePickerAsset, prefix: string, mimeType: string) {
  if (asset.fileName) {
    return asset.fileName;
  }

  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${prefix}-${Date.now()}.${extension}`;
}

function buildResizeActions(asset: ImagePicker.ImagePickerAsset): Action[] {
  if (asset.width <= BACKEND_MAX_IMAGE_DIMENSION && asset.height <= BACKEND_MAX_IMAGE_DIMENSION) {
    return [];
  }

  if (asset.width >= asset.height) {
    return [{ resize: { width: CLIENT_UPLOAD_MAX_IMAGE_DIMENSION } }];
  }

  return [{ resize: { height: CLIENT_UPLOAD_MAX_IMAGE_DIMENSION } }];
}

export async function buildUploadImageAsset(
  asset: ImagePicker.ImagePickerAsset,
  fallbackFileNamePrefix: string
): Promise<UploadImageAsset> {
  const mimeType = resolveMimeType(asset);

  if (
    asset.file &&
    asset.width <= BACKEND_MAX_IMAGE_DIMENSION &&
    asset.height <= BACKEND_MAX_IMAGE_DIMENSION &&
    ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)
  ) {
    return {
      uri: asset.uri,
      fileName: resolveFileName(asset, fallbackFileNamePrefix, mimeType),
      mimeType,
      file: asset.file,
    };
  }

  const normalizedImage = await manipulateAsync(asset.uri, buildResizeActions(asset), {
    compress: 0.92,
    format: SaveFormat.JPEG,
  });

  return {
    uri: normalizedImage.uri,
    fileName: `${fallbackFileNamePrefix}-${Date.now()}.jpg`,
    mimeType: UPLOAD_IMAGE_MIME_TYPE,
    file: null,
  };
}
