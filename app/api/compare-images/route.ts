import { NextResponse } from 'next/server';
import {
  handleGeminiRouteError,
  jsonError,
  methodNotAllowedResponse,
  validateSecuredJsonPost,
} from '@/lib/ai/api-security';
import { generateStructuredGeminiJson } from '@/lib/ai/gemini-client';
import {
  COMPARE_IMAGES_RESPONSE_SCHEMA,
  COMPARE_IMAGES_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import { decodeAndValidateBase64Image } from '@/lib/validation/image-validation';
import {
  CompareImagesRequestSchema,
  DirectImageComparisonResultSchema,
  MAX_API_BASE64_CHARS,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function GET() {
  return methodNotAllowedResponse();
}

export async function PUT() {
  return methodNotAllowedResponse();
}

export async function DELETE() {
  return methodNotAllowedResponse();
}

export async function POST(request: Request) {
  const validated = await validateSecuredJsonPost({
    request,
    ratePrefix: 'compare',
    maxRequestsPerMinute: 20,
    maxBodyChars: MAX_API_BASE64_CHARS * 2 + 8192,
    schema: CompareImagesRequestSchema,
    invalidMessage: 'Invalid image comparison request payload.',
  });
  if (!validated.ok) return validated.response;

  const lostDecoded = decodeAndValidateBase64Image(
    validated.data.lostImageBase64,
    validated.data.lostMimeType,
    1.5 * 1024 * 1024
  );
  if (!lostDecoded.valid) {
    return jsonError('INVALID_LOST_IMAGE', lostDecoded.error, 400);
  }

  const foundDecoded = decodeAndValidateBase64Image(
    validated.data.foundImageBase64,
    validated.data.foundMimeType,
    1.5 * 1024 * 1024
  );
  if (!foundDecoded.valid) {
    return jsonError('INVALID_FOUND_IMAGE', foundDecoded.error, 400);
  }

  try {
    const promptText = [
      'Compare Image A (Lost Item) and Image B (Found Item).',
      wrapUntrustedInput('lost_item_summary', validated.data.lostSummary),
      wrapUntrustedInput('found_item_summary', validated.data.foundSummary),
      'Provide visual_compatibility (0 to 1), same_item_type, similarities, differences, distinctive_feature_matches, critical_contradictions, uncertainties, and an evidence-based explanation.',
    ].join('\n\n');

    const result = await generateStructuredGeminiJson({
      systemInstruction: COMPARE_IMAGES_SYSTEM_INSTRUCTION,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: lostDecoded.detectedMime,
                data: Buffer.from(lostDecoded.bytes).toString('base64'),
              },
            },
            {
              inlineData: {
                mimeType: foundDecoded.detectedMime,
                data: Buffer.from(foundDecoded.bytes).toString('base64'),
              },
            },
            { text: promptText },
          ],
        },
      ],
      responseSchema: COMPARE_IMAGES_RESPONSE_SCHEMA,
      validator: DirectImageComparisonResultSchema,
      timeoutMs: 25_000,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          comparison: result.data,
          model: result.model,
          durationMs: result.durationMs,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    return handleGeminiRouteError(err, 'Unable to compare images right now.');
  }
}
