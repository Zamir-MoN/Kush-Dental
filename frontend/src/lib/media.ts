import { apiClient } from './apiClient';

export interface UploadMediaResult {
  success: boolean;
  url: string;
  filename: string;
  category: string;
  width: number;
  height: number;
  sizeBytes: number;
  origBytes: number;
  mimeType: string;
}

/**
 * Upload a raster image to the backend WebP pipeline.
 * Converts to WebP automatically and returns the persisted asset URL.
 */
export const uploadMediaImage = async (file: File, category: string = 'blog'): Promise<UploadMediaResult> => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('category', category);

  return apiClient<UploadMediaResult>('/api/v1/media/upload', {
    method: 'POST',
    body: formData,
  });
};

/**
 * Upload an avatar/profile picture.
 * Converts to WebP with square thumbnail constraints (max 512x512).
 */
export const uploadProfilePicture = async (file: File): Promise<UploadMediaResult> => {
  const formData = new FormData();
  formData.append('file', file);

  return apiClient<UploadMediaResult>('/api/v1/media/profile-picture', {
    method: 'POST',
    body: formData,
  });
};
