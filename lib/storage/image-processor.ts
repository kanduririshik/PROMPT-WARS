import {
  validateImageMagicBytes,
  type AllowedImageMime,
} from '@/lib/validation/image-validation';
import {
  MAX_ORIGINAL_IMAGE_BYTES,
  MAX_PROCESSED_DIMENSION_PX,
  TARGET_PROCESSED_IMAGE_BYTES,
} from '@/lib/validation/schemas';

export interface ProcessedClientImage {
  blob: Blob;
  base64: string;
  mimeType: AllowedImageMime;
  width: number;
  height: number;
  sizeBytes: number;
  hash: string;
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image file could not be decoded. It may be corrupted.'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedImageMime,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode processed image.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Validates file size, magic bytes, decodes image dimensions, strips metadata by re-encoding
 * on canvas, scales down oversized dimensions, and compresses toward <= 1 MB.
 */
export async function validateAndProcessImageFile(
  file: File
): Promise<ProcessedClientImage> {
  if (file.size === 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    throw new Error('Image exceeds the 10 MB maximum upload limit.');
  }

  const rawBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(rawBuffer);
  const sig = validateImageMagicBytes(rawBytes, file.type || undefined);
  if (!sig.valid || !sig.detectedMime) {
    throw new Error(sig.error ?? 'Invalid or unsupported image file.');
  }

  const img = await loadImageElement(new Blob([rawBytes], { type: sig.detectedMime }));
  const origWidth = img.naturalWidth;
  const origHeight = img.naturalHeight;

  if (origWidth < 16 || origHeight < 16) {
    throw new Error('Image dimensions are too small (minimum 16x16 pixels).');
  }

  let targetWidth = origWidth;
  let targetHeight = origHeight;
  const maxDim = Math.max(origWidth, origHeight);
  if (maxDim > MAX_PROCESSED_DIMENSION_PX) {
    const scale = MAX_PROCESSED_DIMENSION_PX / maxDim;
    targetWidth = Math.max(1, Math.round(origWidth * scale));
    targetHeight = Math.max(1, Math.round(origHeight * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context unavailable for image processing.');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Use JPEG for compression efficiency unless PNG is already small
  let outputMime: AllowedImageMime =
    sig.detectedMime === 'image/png' ? 'image/png' : 'image/jpeg';
  let quality = 0.86;
  let processedBlob = await canvasToBlob(canvas, outputMime, quality);

  if (processedBlob.size > TARGET_PROCESSED_IMAGE_BYTES) {
    outputMime = 'image/jpeg';
    while (processedBlob.size > TARGET_PROCESSED_IMAGE_BYTES && quality >= 0.45) {
      quality -= 0.12;
      processedBlob = await canvasToBlob(canvas, outputMime, quality);
    }
  }

  const processedBuffer = await processedBlob.arrayBuffer();
  const hash = await computeSha256Hex(processedBuffer);
  const base64 = await blobToBase64(processedBlob);

  return {
    blob: processedBlob,
    base64,
    mimeType: outputMime,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: processedBlob.size,
    hash,
  };
}
