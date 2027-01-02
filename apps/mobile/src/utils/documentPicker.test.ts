import { describe, it, expect, vi } from 'vitest';

vi.mock('expo-document-picker', () => ({ getDocumentAsync: vi.fn() }));
vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
}));

import { resolveDocumentMimeType } from './documentPicker';

describe('resolveDocumentMimeType', () => {
  it('accepts valid reported MIME types directly', () => {
    expect(resolveDocumentMimeType('receipt.bin', 'application/pdf')).toBe('application/pdf');
    expect(resolveDocumentMimeType('photo', 'image/jpeg')).toBe('image/jpeg');
    expect(resolveDocumentMimeType('photo', 'image/png')).toBe('image/png');
    expect(resolveDocumentMimeType('photo', 'image/webp')).toBe('image/webp');
    expect(resolveDocumentMimeType('photo', 'image/heic')).toBe('image/heic');
  });

  it('normalizes parameters, case, and aliases', () => {
    expect(resolveDocumentMimeType('file', 'IMAGE/JPEG; charset=utf-8')).toBe('image/jpeg');
    expect(resolveDocumentMimeType('file', 'image/jpg')).toBe('image/jpeg');
    expect(resolveDocumentMimeType('file', 'image/heif')).toBe('image/heic');
  });

  it('infers MIME type from extension when reported type is octet-stream or missing', () => {
    for (const reported of ['application/octet-stream', '', null, undefined]) {
      expect(resolveDocumentMimeType('boarding-pass.pdf', reported)).toBe('application/pdf');
      expect(resolveDocumentMimeType('BOARDING.PDF', reported)).toBe('application/pdf');
      expect(resolveDocumentMimeType('photo.jpg', reported)).toBe('image/jpeg');
      expect(resolveDocumentMimeType('photo.jpeg', reported)).toBe('image/jpeg');
      expect(resolveDocumentMimeType('scan.PNG', reported)).toBe('image/png');
      expect(resolveDocumentMimeType('ticket.webp', reported)).toBe('image/webp');
      expect(resolveDocumentMimeType('IMG_001.HEIC', reported)).toBe('image/heic');
      expect(resolveDocumentMimeType('IMG_002.heif', reported)).toBe('image/heic');
    }
  });

  it('returns null for unsupported extensions or missing extension with unknown MIME', () => {
    expect(resolveDocumentMimeType('document.docx', 'application/octet-stream')).toBeNull();
    expect(resolveDocumentMimeType('archive.zip', 'application/zip')).toBeNull();
    expect(resolveDocumentMimeType('pass.pkpass', 'application/vnd.apple.pkpass')).toBeNull();
    expect(resolveDocumentMimeType('noext', 'application/octet-stream')).toBeNull();
    expect(resolveDocumentMimeType('.pdf', null)).toBeNull();
  });
});
