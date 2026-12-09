import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_ORIGINAL_IMAGE_BYTES,
  MAX_SERVER_IMAGE_DIMENSION_PX,
  MAX_SERVER_IMAGE_PIXELS,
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
 * Extracts image width and height directly from binary headers (PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X)
 * so decompression pixel bombs are caught server-side without decoding pixels in memory.
 */
export function extractImageDimensions(
  bytes: Uint8Array,
  mimeType: AllowedImageMime
): { width: number; height: number } | null {
  if (mimeType === 'image/png') {
    if (
      bytes.length >= 24 &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      const width =
        ((bytes[16]! << 24) |
          (bytes[17]! << 16) |
          (bytes[18]! << 8) |
          bytes[19]!) >>>
        0;
      const height =
        ((bytes[20]! << 24) |
          (bytes[21]! << 16) |
          (bytes[22]! << 8) |
          bytes[23]!) >>>
        0;
      return { width, height };
    }
    return null;
  }

  if (mimeType === 'image/webp' && bytes.length >= 30) {
    const chunk = String.fromCharCode(
      bytes[12]!,
      bytes[13]!,
      bytes[14]!,
      bytes[15]!
    );
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return { width, height };
    }
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const b0 = bytes[21]!;
      const b1 = bytes[22]!;
      const b2 = bytes[23]!;
      const b3 = bytes[24]!;
      const width = 1 + (b0 | ((b1 & 0x3f) << 8));
      const height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
      return { width, height };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) {
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      return { width, height };
    }
    return null;
  }

  if (mimeType === 'image/jpeg') {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1]!;
      // SOF0, SOF1, SOF2
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
        const width = (bytes[offset + 7]! << 8) | bytes[offset + 8]!;
        return { width, height };
      }
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x00) {
        offset += 2;
        continue;
      }
      const segmentLen = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
      if (segmentLen < 2) break;
      offset += 2 + segmentLen;
    }
    return null;
  }

  return null;
}

/**
 * Decodes base64 (stripping optional data URL prefix) into Uint8Array and validates magic bytes,
 * binary byte limit, and encoded image dimension bounds.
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

  const dims = extractImageDimensions(bytes, sig.detectedMime);
  if (dims) {
    if (dims.width < 16 || dims.height < 16) {
      return {
        valid: false,
        error: 'Image dimensions are too small (minimum 16x16 pixels).',
      };
    }
    if (
      dims.width > MAX_SERVER_IMAGE_DIMENSION_PX ||
      dims.height > MAX_SERVER_IMAGE_DIMENSION_PX ||
      dims.width * dims.height > MAX_SERVER_IMAGE_PIXELS
    ) {
      return {
        valid: false,
        error: `Image dimensions (${dims.width}x${dims.height}) exceed safe server processing limits.`,
      };
    }
  }

  return { valid: true, bytes, detectedMime: sig.detectedMime };
}
