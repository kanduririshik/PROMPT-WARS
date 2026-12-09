import { z } from 'zod';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_ORIGINAL_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const TARGET_PROCESSED_IMAGE_BYTES = 1024 * 1024; // 1 MB
export const MAX_PROCESSED_DIMENSION_PX = 1600;
export const MAX_SERVER_IMAGE_DIMENSION_PX = 8192;
export const MAX_SERVER_IMAGE_PIXELS = 25_000_000;
export const MAX_API_BASE64_CHARS = 2_400_000;

export const GeminiVisionResultSchema = z
  .object({
    item_detected: z.boolean(),
    item_name: z.string().trim().max(120).nullable(),
    category: z.string().trim().max(80).nullable(),
    brand: z.string().trim().max(80).nullable(),
    colors: z.array(z.string().trim().max(40)).max(6),
    material: z.string().trim().max(80).nullable(),
    shape: z.string().trim().max(80).nullable(),
    distinctive_features: z.array(z.string().trim().max(180)).max(14),
    visible_damage: z.array(z.string().trim().max(180)).max(10),
    description: z.string().trim().max(500),
    uncertainties: z.array(z.string().trim().max(220)).max(10),
    multiple_items_detected: z.boolean(),
  })
  .strict();

export const AnalyzeImageRequestSchema = z
  .object({
    imageBase64: z.string().min(16).max(MAX_API_BASE64_CHARS),
    mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  })
  .strict();

export const CompareImagesRequestSchema = z
  .object({
    lostImageBase64: z.string().min(16).max(MAX_API_BASE64_CHARS),
    lostMimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
    foundImageBase64: z.string().min(16).max(MAX_API_BASE64_CHARS),
    foundMimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
    lostSummary: z.string().trim().min(2).max(500),
    foundSummary: z.string().trim().min(2).max(500),
  })
  .strict();

export const DirectImageComparisonResultSchema = z
  .object({
    visual_compatibility: z.number().min(0).max(1),
    same_item_type: z.boolean(),
    similarities: z.array(z.string().trim().max(200)).max(8),
    differences: z.array(z.string().trim().max(200)).max(8),
    distinctive_feature_matches: z.array(z.string().trim().max(200)).max(8),
    critical_contradictions: z.array(z.string().trim().max(200)).max(8),
    uncertainties: z.array(z.string().trim().max(200)).max(8),
    explanation: z.string().trim().max(500),
  })
  .strict();

export const GenerateQuestionsRequestSchema = z
  .object({
    itemName: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(80),
    publicDescription: z.string().trim().min(2).max(600),
    privateEvidence: z.string().trim().min(4).max(1000),
  })
  .strict();

export const GenerateQuestionsResponseSchema = z
  .object({
    requires_human_review: z.boolean(),
    reason: z.string().trim().max(300).nullable(),
    questions: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(32),
            question: z.string().trim().min(5).max(300),
          })
          .strict()
      )
      .max(3),
  })
  .strict();

export const VerifyOwnershipRequestSchema = z
  .object({
    itemName: z.string().trim().min(2).max(120),
    privateEvidence: z.string().trim().min(4).max(1000),
    questionsAndAnswers: z
      .array(
        z
          .object({
            question: z.string().trim().min(5).max(300),
            answer: z.string().trim().min(1).max(600),
          })
          .strict()
      )
      .min(1)
      .max(3),
  })
  .strict();

export const OwnershipAssessmentResultSchema = z
  .object({
    assessment: z.enum(['supported', 'unsupported', 'inconclusive']),
    public_summary: z.string().trim().min(4).max(500),
    contradictions_detected: z.boolean(),
    requires_reviewer_assessment: z.boolean(),
  })
  .strict();

export function isSafeExternalHttpUrl(urlInput: string): boolean {
  try {
    const parsed = new URL(urlInput);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const ReportInputSchema = z.object({
  itemName: z.string().trim().min(2, 'Item name must be at least 2 characters.').max(120),
  category: z.string().trim().min(2, 'Category is required.').max(80),
  description: z
    .string()
    .trim()
    .min(10, 'Please provide a meaningful description (at least 10 characters).')
    .max(1000),
  primaryColor: z.string().trim().min(2, 'Primary color is required.').max(60),
  brand: z.string().trim().max(80).nullable().optional(),
  location: z.string().trim().min(2, 'Location is required.').max(140),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required.'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Valid time (HH:MM) is required.'),
  distinctiveCharacteristics: z.array(z.string().trim().max(180)).max(15),
});

export function validateTimestampNotUnreasonableFuture(
  dateStr: string,
  timeStr: string,
  nowMs: number = Date.now()
): { valid: boolean; isoString: string; error?: string } {
  const localCandidate = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(localCandidate.getTime())) {
    return { valid: false, isoString: '', error: 'Invalid date or time value.' };
  }
  const maxAllowedMs = nowMs + 15 * 60 * 1000;
  if (localCandidate.getTime() > maxAllowedMs) {
    return {
      valid: false,
      isoString: '',
      error: 'Timestamp cannot be in the future.',
    };
  }
  return { valid: true, isoString: localCandidate.toISOString() };
}
