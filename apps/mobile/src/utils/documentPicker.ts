import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

// Matches the 10 MB file_size_limit on the expense-documents / transfer-documents / activity-documents Storage buckets.
export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024;

// Matches storage.buckets.allowed_mime_types on the three private document buckets.
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
]);

const MIME_TYPE_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/heif': 'image/heic',
};

const EXTENSION_TO_MIME_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heic',
  pdf: 'application/pdf',
};

export class DocumentTooLargeError extends Error {
  constructor() {
    super('DOCUMENT_TOO_LARGE');
  }
}

export class UnsupportedDocumentTypeError extends Error {
  constructor() {
    super('UNSUPPORTED_DOCUMENT_TYPE');
  }
}

export class CameraPermissionDeniedError extends Error {
  constructor() {
    super('CAMERA_PERMISSION_DENIED');
  }
}

/**
 * Resolves a safe, bucket-allowed MIME type from the picker's reported type and/or
 * filename extension. Falls back to the extension when browsers/OSes report an
 * empty value or generic `application/octet-stream` (Sentry REACT-NATIVE-15).
 * Returns `null` when the file type is not supported by the Storage buckets.
 */
export function resolveDocumentMimeType(fileName: string, reportedMimeType?: string | null): string | null {
  if (reportedMimeType) {
    const base = reportedMimeType.split(';', 1)[0].trim().toLowerCase();
    const normalized = MIME_TYPE_ALIASES[base] ?? base;
    if (ALLOWED_DOCUMENT_MIME_TYPES.has(normalized)) {
      return normalized;
    }
  }

  const dot = fileName.lastIndexOf('.');
  if (dot > 0 && dot < fileName.length - 1) {
    const ext = fileName.slice(dot + 1).trim().toLowerCase();
    const inferred = EXTENSION_TO_MIME_TYPE[ext];
    if (inferred) return inferred;
  }

  return null;
}

export interface PickedDocumentFile {
  uri: string;
  fileName: string;
  mimeType: string;
}

/** Opens the system file/photo picker restricted to images + PDF. Returns null if cancelled. */
export async function pickDocumentFile(): Promise<PickedDocumentFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['image/*', 'application/pdf'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  if (asset.size && asset.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    throw new DocumentTooLargeError();
  }

  const mimeType = resolveDocumentMimeType(asset.name, asset.mimeType);
  if (!mimeType) {
    throw new UnsupportedDocumentTypeError();
  }

  return {
    uri: asset.uri,
    fileName: asset.name,
    mimeType,
  };
}

/** Opens the device camera to capture a receipt/document photo. Returns null if cancelled.
 * Throws CameraPermissionDeniedError if permission is refused — same permission-then-launch
 * shape as the existing avatar picker (apps/mobile/app/(tabs)/profile.tsx's handleAvatarChange)
 * for consistency, just via expo-image-picker's camera entry point instead of its library one
 * (no new native dependency — expo-image-picker is already installed for avatar upload). */
export async function pickDocumentFromCamera(): Promise<PickedDocumentFile | null> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    throw new CameraPermissionDeniedError();
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.8,
  });
  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  if (asset.fileSize && asset.fileSize > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    throw new DocumentTooLargeError();
  }

  const fileName = asset.fileName ?? `photo-${Date.now()}.jpg`;
  const mimeType = resolveDocumentMimeType(fileName, asset.mimeType) ?? 'image/jpeg';

  return {
    uri: asset.uri,
    fileName,
    mimeType,
  };
}

/** Reads a picked file's URI into an ArrayBuffer suitable for supabase.storage upload — same fetch()-based approach already used for avatar uploads on both native and web. */
export async function readFileAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return response.arrayBuffer();
}
