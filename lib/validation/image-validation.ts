import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_ORIGINAL_IMAGE_BYTES,
} from './schemas';

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface ImageSignatureResult {
  valid: boolean;
  detectedMime: AllowedImageMime | null;
  error?: string;
}

/**
 * Validates actual file magic bytes for JPEG, PNG, and WebP.
 * Prevents renamed non-image files (e.g. text/exe renamed to .jpg) from passing validation.
 */
export function validateImageMagicBytes(
  bytes: Uint8Array,
  declaredMime?: string
): ImageSignatureResult {
  if (bytes.length < 12) {
    return {
      valid: false,
      detectedMime: null,
      error: 'File is too small or corrupted to be a valid image.',
    };
  }

  let detectedMime: AllowedImageMime | null = null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedMime = 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedMime = 'image/png';
  }
  // WebP: RIFF .... WEBP
  else if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detectedMime = 'image/webp';
  }

  if (!detectedMime) {
    return {
      valid: false,
      detectedMime: null,
      error:
        'Unsupported or corrupted image file. Only genuine JPEG, PNG, and WebP images are accepted.',
    };
  }

  if (
    declaredMime &&
    ALLOWED_IMAGE_MIME_TYPES.includes(declaredMime as AllowedImageMime) &&
    declaredMime !== detectedMime
  ) {
    return {
      valid: false,
      detectedMime: null,
      error: `Image file signature (${detectedMime}) does not match declared type (${declaredMime}).`,
    };
  }

  return { valid: true, detectedMime };
}

/**
 * Decodes base64 (stripping optional data URL prefix) into Uint8Array and validates magic bytes + byte limit.
 */
export function decodeAndValidateBase64Image(
  base64Input: string,
  declaredMime: string,
  maxBytes: number = MAX_ORIGINAL_IMAGE_BYTES
): { valid: true; bytes: Uint8Array; detectedMime: AllowedImageMime } | { valid: false; error: string } {
  const cleaned = base64Input.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { valid: false, error: 'Invalid base64 image encoding.' };
  }

  const approxBytes = Math.floor((cleaned.length * 3) / 4);
  if (approxBytes > maxBytes) {
    return {
      valid: false,
      error: `Image payload exceeds the maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    };
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length > maxBytes) {
    return {
      valid: false,
      error: `Image payload exceeds the maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    };
  }

  const bytes = new Uint8Array(buffer);
  const sig = validateImageMagicBytes(bytes, declaredMime);
  if (!sig.valid || !sig.detectedMime) {
    return { valid: false, error: sig.error ?? 'Invalid image signature.' };
  }

  return { valid: true, bytes, detectedMime: sig.detectedMime };
}
